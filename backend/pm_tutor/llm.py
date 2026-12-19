"""Thin model client. Responses are plain dicts shaped like the Messages API:
{"stop_reason": "tool_use" | "end_turn", "content": [text / tool_use blocks]}.
"""
import json
import os
import re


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


class AnthropicLLM:
    """Claude via Vertex AI (default) or the direct Anthropic API.

    Env vars:
      TUTOR_MODEL        required; the model id for your backend. On Vertex, copy
                         the exact id from Model Garden.
      LLM_BACKEND        "vertex" (default) or "anthropic"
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
