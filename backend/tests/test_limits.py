"""Own-data check in the chat tutor's tools, and per-learner daily limits on cases and chat."""
import json

import pytest
from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.limits import LimitError, spend
from pm_tutor.store import MemoryStore
from pm_tutor.tools import ToolError, Tools
from tests.fake_llm import NUMBERS_OK, FakeLLM, text
from tests.test_new_cases import CASES, OK
from tests.test_tutor import make_scenario


def client(script=()):
    llm = FakeLLM(list(script))
    store = MemoryStore()
    return TestClient(create_app(store, lambda: llm)), llm, store


# ---- chat tools only touch the learner's own cases ---------------------------------------------

def test_chat_tools_refuse_a_case_that_belongs_to_someone_else():
    store = MemoryStore()
    sid = make_scenario(store)                       # owned by "me"
    mine, other = Tools(store, FakeLLM([]), "me", "s1"), Tools(store, FakeLLM([]), "you", "s2")
    assert mine._scenario(sid)["learner_id"] == "me"
    for call in (lambda: other._t_verify_scenario(sid), lambda: other._t_persona_reply(sid, "hi"),
                 lambda: other._t_interviewer_reply(sid, "answer"), lambda: other._t_grade_answer(sid, "answer")):
        with pytest.raises(ToolError, match="unknown scenario_id"):
            call()
    assert other.call("grade_answer", {"scenario_id": sid, "learner_answer": "x"})["error"].startswith("unknown scenario_id")


def test_a_foreign_case_looks_the_same_as_a_missing_one():
    store = MemoryStore()
    sid = make_scenario(store)
    other = Tools(store, FakeLLM([]), "you", "s")
    with pytest.raises(ToolError) as foreign:
        other._scenario(sid)
    with pytest.raises(ToolError) as missing:
        other._scenario("nope")
    assert str(foreign.value).replace(sid, "X") == str(missing.value).replace("nope", "X")


# ---- the limits helper -------------------------------------------------------------------------

def test_spend_counts_per_learner_and_kind_and_stops_at_the_cap(monkeypatch):
    monkeypatch.setenv("CASE_DAILY_CAP", "2")
    store = MemoryStore()
    assert spend(store, "a", "case") == 1 and spend(store, "a", "case") == 0
    with pytest.raises(LimitError) as e:
        spend(store, "a", "case")
    assert e.value.status == 429 and "2 new cases" in e.value.message
    assert spend(store, "b", "case") == 1            # another learner is unaffected
    assert spend(store, "a", "chat") == 59           # another kind is unaffected (default 60)


def test_a_new_day_resets_the_count(monkeypatch):
    monkeypatch.setenv("CASE_DAILY_CAP", "1")
    store = MemoryStore()
    spend(store, "a", "case")
    learner = store.get_learner("a")
    learner["usage"]["case"]["day"] = "2000-01-01"
    store.save_learner("a", learner)
    assert spend(store, "a", "case") == 0


def test_a_bad_cap_setting_falls_back_to_the_default(monkeypatch):
    monkeypatch.setenv("CHAT_DAILY_CAP", "lots")
    assert spend(MemoryStore(), "a", "chat") == 59


# ---- through the API ---------------------------------------------------------------------------

def test_new_cases_are_limited_but_pool_hits_are_free(monkeypatch):
    monkeypatch.setenv("CASE_DAILY_CAP", "1")
    c, llm, store = client()
    llm.script = [text(json.dumps(CASES["strategy"])), NUMBERS_OK, OK]
    assert c.post("/api/learners/a/practice/case?kind=strategy").status_code == 200
    r = c.post("/api/learners/a/practice/case?kind=strategy")
    assert r.status_code == 429 and "new cases" in r.json()["detail"]
    llm.script = [text(json.dumps(CASES["strategy"])), NUMBERS_OK, OK]
    assert c.post("/api/learners/b/practice/case?kind=strategy").status_code == 200   # other learner
    # a case served from the pool is free: learner "c" takes learner a's shared case with no model call and no count
    llm.script = []
    r = c.post("/api/learners/c/practice/case?kind=strategy")
    assert r.status_code == 200
    assert store.get_learner("c").get("usage", {}).get("case") is None


def test_chat_is_limited_per_learner(monkeypatch):
    monkeypatch.setenv("CHAT_DAILY_CAP", "1")
    c, llm, _ = client([text("hello")])
    assert c.post("/api/learners/a/chat", json={"text": "hi"}).status_code == 200
    r = c.post("/api/learners/a/chat", json={"text": "again"})
    assert r.status_code == 429 and "chat messages" in r.json()["detail"]
    llm.script = [text("hello b")]
    assert c.post("/api/learners/b/chat", json={"text": "hi"}).status_code == 200
