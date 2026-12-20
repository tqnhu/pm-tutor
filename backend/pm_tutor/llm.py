"""Thin model client. Responses are plain dicts shaped like the Messages API:
{"stop_reason": "tool_use" | "end_turn", "content": [text / tool_use blocks]}.
"""
import base64
import json
import os
import re
import uuid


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
    Speaks the same dict format as AnthropicLLM, so the loop and tools do not change.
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
        return {"stop_reason": "tool_use" if calls else "end_turn", "content": blocks}


class AnthropicLLM:
    """Claude via Vertex AI (default) or the direct Anthropic API.

    Env vars:
      TUTOR_MODEL        required; the model id for your backend. On Vertex, copy
                         the exact id from Model Garden.
      LLM_BACKEND        "vertex" (default), "anthropic" or "gemini" or "gemini-vertex" (see GeminiLLM)
      GOOGLE_CLOUD_PROJECT, VERTEX_REGION   used by the vertex backend
      ANTHROPIC_API_KEY  used by the anthropic backend
    """

    def __init__(self, model=None, backend=None):
        self.model = model or os.environ.get("TUTOR_MODEL")
        if not self.model:
            raise RuntimeError("Set TUTOR_MODEL to a model id available in your project.")
        backend = backend or os.environ.get("LLM_BACKEND", "vertex")
        if backend == "vertex":
            from anthropic import AnthropicVertex
            self.client = AnthropicVertex(
                project_id=os.environ["GOOGLE_CLOUD_PROJECT"],
                region=os.environ.get("VERTEX_REGION", "us-east5"),
            )
        else:
            from anthropic import Anthropic
            self.client = Anthropic()

    def create(self, *, system, messages, tools=None, max_tokens=2048):
        kwargs = dict(model=self.model, system=system, messages=messages, max_tokens=max_tokens)
        if tools:
            kwargs["tools"] = tools
        resp = self.client.messages.create(**kwargs)
        blocks = []
        for b in resp.content:
            if b.type == "text":
                blocks.append({"type": "text", "text": b.text})
            elif b.type == "tool_use":
                blocks.append({"type": "tool_use", "id": b.id, "name": b.name, "input": b.input})
        return {"stop_reason": resp.stop_reason, "content": blocks}


def make_llm():
    """LLM_BACKEND=gemini (Gemini API key), vertex (Claude on Vertex AI) or anthropic."""
    backend = os.environ.get("LLM_BACKEND")
    if backend == "gemini":
        return GeminiLLM()
    if backend == "gemini-vertex":
        return GeminiLLM(vertex=True)
    return AnthropicLLM()
