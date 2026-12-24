"""Thin model client. Responses are plain dicts shaped like the Messages API:
{"stop_reason": "tool_use" | "end_turn", "content": [text / tool_use blocks]}.
"""
import base64
import json
import logging
import os
import re
import sys
import uuid


log = logging.getLogger("pm_tutor.usage")
log.setLevel(logging.INFO)  # visible without config; on Cloud Run stderr lines land in the logs
if not logging.getLogger().handlers and not log.handlers:
    log.addHandler(logging.StreamHandler())


class UsageLog:
    """Wraps any model client and logs input/output tokens for every call, labelled with the calling
    function (e.g. turn, _t_grade_answer, ask_json's caller). Totals per label are kept in .totals."""

    def __init__(self, llm):
        self.llm, self.totals = llm, {}
        self.on_call = None  # called before every model call, e.g. to count it

    def __getattr__(self, name):
        return getattr(self.llm, name)

    def create(self, **kw):
        if self.on_call:
            self.on_call()
        resp = self.llm.create(**kw)
        f = sys._getframe(1)
        if f.f_code.co_name == "ask_json":  # the real caller is one frame up
            f = f.f_back
        label = f.f_code.co_name
        u = resp.get("usage") or {}
        t = self.totals.setdefault(label, {"calls": 0, "input": 0, "output": 0})
        t["calls"] += 1
        t["input"] += u.get("input", 0)
        t["output"] += u.get("output", 0)
        log.info("llm_usage label=%s input=%s output=%s msgs=%s tools=%s", label, u.get("input", 0),
                 u.get("output", 0), len(kw.get("messages", [])), bool(kw.get("tools")))
        return resp


def text_of(resp: dict) -> str:
    return "".join(b["text"] for b in resp["content"] if b["type"] == "text").strip()


def parse_json(text: str) -> dict:
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip())
    start, end = text.find("{"), text.rfind("}")
    if start == -1 or end <= start:
        raise ValueError("no JSON object found")
    return json.loads(text[start:end + 1])


def ask_json(llm, system: str, user: str, max_tokens: int = 2000) -> dict:
    """One sub-call that must return a JSON object; retries once on bad output."""
    system += "\n\nReply with a single JSON object and nothing else."
    messages = [{"role": "user", "content": user}]
    for _ in range(2):
        resp = llm.create(system=system, messages=messages, max_tokens=max_tokens)
        try:
            return parse_json(text_of(resp))
        except ValueError:
            messages += [
                {"role": "assistant", "content": text_of(resp) or "(empty)"},
                {"role": "user", "content": "That was not valid JSON. Reply with only the JSON object."},
            ]
    raise ValueError("model did not return valid JSON")


class GeminiLLM:
    """Gemini through the Gemini Developer API (free tier with an AI Studio key) or Vertex AI.

    Env vars: TUTOR_MODEL (default gemini-3.5-flash).
      LLM_BACKEND=gemini         needs GEMINI_API_KEY
      LLM_BACKEND=gemini-vertex  no key: uses the runtime service account (role aiplatform.user);
                                 GOOGLE_CLOUD_PROJECT, and VERTEX_LOCATION (default "global").
    Returns Messages-API-shaped dicts, so the loop and tools do not depend on the model vendor.
    Free-tier inputs may be used by Google to improve its products; use a billed key for real learners.
    """

    def __init__(self, model=None, client=None, vertex=False):
        self.model = model or os.environ.get("TUTOR_MODEL") or "gemini-3.5-flash"
        if client is None:
            from google import genai
            if vertex:
                client = genai.Client(vertexai=True, project=os.environ["GOOGLE_CLOUD_PROJECT"],
                                      location=os.environ.get("VERTEX_LOCATION", "global"))
            else:
                key = os.environ.get("GEMINI_API_KEY")
                if not key:
                    raise RuntimeError("Set GEMINI_API_KEY (create one in Google AI Studio).")
                client = genai.Client(api_key=key)
        self.client = client

    @staticmethod
    def _contents(messages):
        from google.genai import types
        names, out = {}, []  # tool_use id -> function name, needed to answer a call
        for m in messages:
            role = "model" if m["role"] == "assistant" else "user"
            blocks = [{"type": "text", "text": m["content"]}] if isinstance(m["content"], str) else m["content"]
            parts = []
            for b in blocks:
                if b["type"] == "text":
                    if b["text"]:
                        parts.append(types.Part(text=b["text"]))
                elif b["type"] == "tool_use":
                    names[b["id"]] = b["name"]
                    sig = base64.b64decode(b["sig"]) if b.get("sig") else None
                    parts.append(types.Part(function_call=types.FunctionCall(name=b["name"], args=b["input"]),
                                            thought_signature=sig))
                elif b["type"] == "tool_result":
                    try:
                        body = json.loads(b["content"])
                    except (TypeError, ValueError):
                        body = {"result": b["content"]}
                    body = body if isinstance(body, dict) else {"result": body}
                    parts.append(types.Part(function_response=types.FunctionResponse(
                        name=names.get(b["tool_use_id"], "unknown"), response=body)))
            if parts:
                out.append(types.Content(role=role, parts=parts))
        return out

    def create(self, *, system, messages, tools=None, max_tokens=2048):
        from google.genai import types
        # Gemini 3 counts its thinking tokens against the output limit, so leave room for them.
        cfg = dict(system_instruction=system, max_output_tokens=max_tokens + 4096)
        if tools:
            cfg["tools"] = [types.Tool(function_declarations=[
                types.FunctionDeclaration(name=t["name"], description=t.get("description", ""),
                                          parameters_json_schema=t["input_schema"]) for t in tools])]
            cfg["automatic_function_calling"] = types.AutomaticFunctionCallingConfig(disable=True)
        resp = self.client.models.generate_content(
            model=self.model, contents=self._contents(messages),
            config=types.GenerateContentConfig(**cfg))
        blocks, calls = [], 0
        cand = resp.candidates[0] if resp.candidates else None
        for part in (cand.content.parts or []) if cand and cand.content else []:
            if part.function_call:
                calls += 1
                sig = base64.b64encode(part.thought_signature).decode() if part.thought_signature else None
                blocks.append({"type": "tool_use", "id": f"call_{uuid.uuid4().hex[:12]}",
                               "name": part.function_call.name,
                               "input": dict(part.function_call.args or {}), "sig": sig})
            elif part.text and not part.thought:
                blocks.append({"type": "text", "text": part.text})
        um = getattr(resp, "usage_metadata", None)
        usage = {"input": getattr(um, "prompt_token_count", 0) or 0,
                 "output": (getattr(um, "candidates_token_count", 0) or 0) + (getattr(um, "thoughts_token_count", 0) or 0)}
        return {"stop_reason": "tool_use" if calls else "end_turn", "content": blocks, "usage": usage}


def make_llm():
    """LLM_BACKEND=gemini (default, Gemini API key) or gemini-vertex (Vertex AI service account)."""
    backend = os.environ.get("LLM_BACKEND", "gemini")
    if backend == "gemini":
        return UsageLog(GeminiLLM())
    if backend == "gemini-vertex":
        return UsageLog(GeminiLLM(vertex=True))
    raise RuntimeError(f"Unknown LLM_BACKEND {backend!r}: use gemini or gemini-vertex.")
