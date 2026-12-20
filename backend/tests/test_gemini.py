import base64
from types import SimpleNamespace as NS

from pm_tutor.llm import GeminiLLM

SCHEMA = {"name": "get_learner_state", "description": "d", "input_schema": {"type": "object", "properties": {}}}


class FakeModels:
    def __init__(self, parts):
        self.parts, self.seen = parts, []

    def generate_content(self, *, model, contents, config):
        self.seen.append((model, contents, config))
        return NS(candidates=[NS(content=NS(parts=self.parts))])


def llm(parts):
    m = FakeModels(parts)
    return GeminiLLM(model="m", client=NS(models=m)), m


def test_tool_call_becomes_tool_use_block_with_signature():
    call = NS(function_call=NS(name="get_learner_state", args={"a": 1}), thought_signature=b"sig", text=None, thought=False)
    g, _ = llm([call])
    r = g.create(system="s", messages=[{"role": "user", "content": "hi"}], tools=[SCHEMA])
    b = r["content"][0]
    assert r["stop_reason"] == "tool_use" and b["name"] == "get_learner_state" and b["input"] == {"a": 1}
    assert base64.b64decode(b["sig"]) == b"sig"


def test_text_reply_and_thoughts_dropped():
    parts = [NS(function_call=None, text="thinking", thought=True, thought_signature=None),
             NS(function_call=None, text="Hello", thought=False, thought_signature=None)]
    g, _ = llm(parts)
    r = g.create(system="s", messages=[{"role": "user", "content": "hi"}])
    assert r["stop_reason"] == "end_turn" and r["content"] == [{"type": "text", "text": "Hello"}]
    assert r["usage"] == {"input": 0, "output": 0}  # a response without usage data counts as zero


def test_history_round_trip_maps_tool_results_to_function_names():
    g, m = llm([NS(function_call=None, text="ok", thought=False, thought_signature=None)])
    msgs = [{"role": "user", "content": "hi"},
            {"role": "assistant", "content": [{"type": "tool_use", "id": "x1", "name": "get_learner_state", "input": {}, "sig": None}]},
            {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "x1", "content": '{"mastery": 30}', "is_error": False}]}]
    g.create(system="s", messages=msgs, tools=[SCHEMA])
    contents = m.seen[0][1]
    assert [c.role for c in contents] == ["user", "model", "user"]
    assert contents[1].parts[0].function_call.name == "get_learner_state"
    fr = contents[2].parts[0].function_response
    assert fr.name == "get_learner_state" and fr.response == {"mastery": 30}
