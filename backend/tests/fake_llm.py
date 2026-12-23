"""A scripted stand-in for the model. Each script entry is a response dict or a
callable taking the call's kwargs and returning one."""
import itertools

_ids = itertools.count(1)


def tool(name, args):
    return {"stop_reason": "tool_use",
            "content": [{"type": "tool_use", "id": f"tu_{next(_ids)}", "name": name, "input": args}]}


def text(t):
    return {"stop_reason": "end_turn", "content": [{"type": "text", "text": t}]}


NUMBERS_OK = text('{"checks": [], "consistent": true, "mismatch": ""}')


class FakeLLM:
    def __init__(self, script):
        self.script = list(script)
        self.calls = []

    def create(self, **kwargs):
        self.calls.append(kwargs)
        if not self.script:
            raise AssertionError("model called more times than the test scripted")
        step = self.script.pop(0)
        return step(kwargs) if callable(step) else step
