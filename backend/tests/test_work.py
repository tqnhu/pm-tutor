"""Unfinished work follows the learner between devices, and a device that fell behind cannot overwrite it."""
import json
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from tests import stores
from tests.fake_llm import FakeLLM, text
from tests.fake_llm import NUMBERS_OK
from tests.test_retake import CASE, MY, OK, grade


@pytest.fixture(params=stores.KINDS)
def env(request):
    store = stores.make(request.param)
    llm = FakeLLM([])
    return TestClient(create_app(store, lambda: llm)), llm, store


def new_case(c, llm):
    llm.script = [text(json.dumps(CASE)), NUMBERS_OK, OK]
    return c.post("/api/learners/a/practice/case?kind=strategy").json()


def items(c, lid="a"):
    return c.get(f"/api/learners/{lid}/work").json()["items"]


def put(c, sid, base, why, lid="a", slot="strategy", **kw):
    return c.put(f"/api/learners/{lid}/work/{slot}", json={"sid": sid, "base": base, "draft": {"why": why}, **kw})


def test_a_new_case_and_its_draft_are_visible_to_another_device(env):
    c, llm, _ = env
    case = new_case(c, llm)
    [w] = items(c)
    assert (w["sid"], w["version"], w["public"], w["difficulty"]) == (case["scenario_id"], case["version"], case["public"], case["difficulty"])
    assert "private" not in w and "commits to one option" not in json.dumps(w)  # the answer key stays on the server
    r = put(c, w["sid"], w["version"], "half a thought", writer="phone")
    assert r.json() == {"version": w["version"] + 1}
    [w2] = items(c)
    assert w2["draft"] == {"why": "half a thought"} and w2["writer"] == "phone"
    assert items(c, "b") == []


def test_a_device_that_fell_behind_is_refused_and_told_what_is_there(env):
    c, llm, _ = env
    case = new_case(c, llm)
    sid, v = case["scenario_id"], case["version"]
    assert put(c, sid, v, "written on the laptop").status_code == 200
    r = put(c, sid, v, "older text from the phone")
    assert r.status_code == 409
    assert r.json()["work"]["draft"] == {"why": "written on the laptop"}
    assert items(c)[0]["draft"] == {"why": "written on the laptop"}


def test_submitting_clears_the_work_and_a_stale_draft_cannot_bring_it_back(env):
    c, llm, _ = env
    case = new_case(c, llm)
    sid, v = case["scenario_id"], case["version"]
    llm.script = [grade(3)]
    assert c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": MY}).status_code == 200
    assert items(c) == []
    for base in (v, 0):
        r = put(c, sid, base, "late save")
        assert r.status_code == 409 and r.json()["work"] is None
    assert items(c) == []


def test_a_newer_case_takes_the_slot_and_discard_only_removes_its_own(env):
    c, llm, _ = env
    old = new_case(c, llm)
    llm.script = [text(json.dumps({**CASE, "title": "Another one"})), NUMBERS_OK, OK]
    new = c.post("/api/learners/a/practice/case?kind=strategy").json()
    assert put(c, old["scenario_id"], old["version"], "x").json()["work"]["sid"] == new["scenario_id"]
    c.delete(f"/api/learners/a/work/strategy?sid={old['scenario_id']}")
    assert [w["sid"] for w in items(c)] == [new["scenario_id"]]
    c.delete(f"/api/learners/a/work/strategy?sid={new['scenario_id']}")
    assert items(c) == []


def test_a_draft_saved_before_this_feature_is_taken_in_only_if_the_case_is_the_learners(env):
    c, llm, store = env
    sid = new_case(c, llm)["scenario_id"]
    c.delete(f"/api/learners/a/work/strategy?sid={sid}")  # as if written before the server kept records
    assert put(c, sid, 0, "not mine", lid="b").status_code == 409
    assert put(c, sid, 0, "wrong slot", slot="prd").status_code == 409
    assert put(c, sid, 0, "old local draft", meta={"difficulty": "easy", "private": "no"}).json() == {"version": 1}
    [w] = items(c)
    assert w["draft"] == {"why": "old local draft"} and w["difficulty"] == "easy" and "private" not in w


def test_drafts_are_checked_and_unknown_fields_dropped(env):
    c, llm, _ = env
    case = new_case(c, llm)
    sid, v = case["scenario_id"], case["version"]
    assert put(c, sid, v, "x" * 50_000).status_code == 422
    assert put(c, sid, v, "x", slot="nonsense").status_code == 404
    r = c.put("/api/learners/a/work/strategy", json={"sid": sid, "base": v, "draft": {"why": "ok", "private": "no", "elapsed": "soon"}})
    assert r.status_code == 200 and items(c)[0]["draft"] == {"why": "ok"}


def test_a_mock_carries_its_conversation_and_refuses_an_answer_to_an_old_question(env):
    c, llm, _ = env
    llm.script = [text(json.dumps({"setting": "A SaaS firm.", "opening_question": "Tell me about a launch.", "private": "notes"})), OK]
    start = c.post("/api/learners/a/mock?kind=behavioral").json()
    sid = start["scenario_id"]
    llm.script = [text("What was the result?")]
    url = f"/api/learners/a/mock/{sid}/answer"
    assert c.post(url, json={"answer": "I shipped it.", "turn": 0}).status_code == 200
    [w] = items(c)
    assert w["slot"] == "mock" and w["turns"] == [{"q": "Tell me about a launch.", "a": "I shipped it."}]
    assert w["pending"] == "What was the result?" and w["done"] is False
    assert c.post(url, json={"answer": "From the other device.", "turn": 0}).status_code == 409
    assert len(items(c)[0]["turns"]) == 1


def test_two_devices_saving_at_the_same_moment_only_one_wins(env):
    c, llm, _ = env
    case = new_case(c, llm)
    with ThreadPoolExecutor(4) as pool:
        codes = sorted(pool.map(lambda i: put(c, case["scenario_id"], case["version"], f"device {i}").status_code, range(4)))
    assert codes == [200, 409, 409, 409]
    assert items(c)[0]["version"] == case["version"] + 1


def test_the_tutor_chat_is_saved_and_restored(env):
    _, _, store = env
    state = {"session_id": "s", "turns": 2, "messages": "[]"}
    store.save_chat("a", state)
    assert store.load_chat("a") == state
    store.delete_chat("a")
    assert store.load_chat("a") is None
