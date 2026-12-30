"""The daily limit on model calls shared by all learners."""
import json
import logging

import pytest
from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.tasks import PATH as TASK_PATH
from pm_tutor.limits import count_call, total_state
from pm_tutor.store import MemoryStore
from tests.fake_llm import NUMBERS_OK, FakeLLM, text
from tests.stores import KINDS, make
from tests.test_new_cases import CASES, OK
from tests.test_tasks import FakeQueue


def client(script=()):
    llm = FakeLLM(list(script))
    store = MemoryStore()
    return TestClient(create_app(store, lambda: llm)), llm, store


def use(store, n):
    for _ in range(n):
        count_call(store)


def strategy():
    return [text(json.dumps(CASES["strategy"])), NUMBERS_OK, OK]


def test_state_moves_at_80_and_100_percent_and_logs_each_once(monkeypatch, caplog):
    monkeypatch.setenv("TOTAL_DAILY_CAP", "10")
    store = MemoryStore()
    with caplog.at_level(logging.WARNING, "pm_tutor.limits"):
        use(store, 7)
        assert total_state(store) == "ok"
        use(store, 1)
        assert total_state(store) == "new_paused"
        use(store, 2)
        assert total_state(store) == "paused"
        use(store, 1)
    assert [r.getMessage().split()[1] for r in caplog.records] == ["level=80", "level=100"]


def test_every_model_call_through_the_api_is_counted(monkeypatch):
    c, llm, store = client(strategy())
    assert c.post("/api/learners/a/practice/case?kind=strategy").status_code == 200
    assert sum(store.model_calls.values()) == len(llm.calls) == 3


def test_an_unreadable_counter_does_not_block():
    class Broken(MemoryStore):
        def model_calls_on(self, day):
            raise RuntimeError("down")

        def count_model_call(self, day):
            raise RuntimeError("down")

    store = Broken()
    count_call(store)
    assert total_state(store) == "ok"


def test_near_the_limit_nothing_new_starts_but_pool_cases_and_grading_stay_open(monkeypatch):
    c, llm, store = client(strategy())
    sid = c.post("/api/learners/a/practice/case?kind=strategy").json()["scenario_id"]
    monkeypatch.setenv("TOTAL_DAILY_CAP", "100")
    use(store, 80 - sum(store.model_calls.values()))
    llm.script, before = [], len(llm.calls)
    assert c.get("/api/learners/a/today").json()["budget"] == "new_paused"
    for path, body in (("chat", {"text": "hi"}), ("coach", {"text": "help"}), ("mock?kind=behavioral", None),
                       ("pushback", None), ("tutor", {"messages": [{"role": "user", "text": "hi"}]}),
                       ("practice/case?kind=metrics", None)):
        r = c.post(f"/api/learners/b/{path}", json=body)
        assert r.status_code == 429 and "midnight UTC" in r.json()["detail"], path
    assert not [k for k in store.daily if k[0] == "b"]          # a refused start costs the learner nothing
    assert c.post("/api/learners/b/practice/case?kind=strategy").status_code == 200  # ready-made
    assert len(llm.calls) == before
    # finishing is still allowed: the submission gets as far as asking the (unscripted) model to grade it
    with pytest.raises(AssertionError, match="more times than"):
        c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": "Focus on one segment."})


def test_at_the_limit_grading_is_refused_and_the_case_stays_open(monkeypatch):
    c, llm, store = client(strategy())
    sid = c.post("/api/learners/a/practice/case?kind=strategy").json()["scenario_id"]
    monkeypatch.setenv("TOTAL_DAILY_CAP", "3")
    llm.script = []
    r = c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": "Focus on one segment."})
    assert r.status_code == 429 and "answer is saved" in r.json()["detail"]
    assert not store.get_scenario(sid).get("graded")
    for path in ("practice/sample", f"practice/{sid}/ask", f"mock/{sid}/answer", f"mock/{sid}/finish"):
        body = {"answer": "x", "question": "x", "turn": 0}
        assert c.post(f"/api/learners/a/{path}", json=body).status_code == 429, path
    assert c.get("/api/learners/a/today").json()["budget"] == "paused"


def test_mock_and_pushback_starts_count_toward_the_learners_new_cases(monkeypatch):
    monkeypatch.setenv("CASE_DAILY_CAP", "0")
    c, llm, _ = client()
    for path in ("mock?kind=behavioral", "pushback"):
        r = c.post(f"/api/learners/a/{path}")
        assert r.status_code == 429 and "count too" in r.json()["detail"]
    assert llm.calls == []


def test_a_queued_pool_top_up_is_skipped_near_the_limit(monkeypatch):
    monkeypatch.setenv("TOTAL_DAILY_CAP", "10")
    llm, store = FakeLLM([]), MemoryStore()
    c = TestClient(create_app(store, lambda: llm, queue=FakeQueue()))
    use(store, 8)
    r = c.post(TASK_PATH, json={"kind": "strategy", "difficulty": "easy", "have": 0},
               headers={"Authorization": "Bearer good"})
    assert r.status_code == 200 and r.json() == {"added": False} and llm.calls == []


@pytest.mark.parametrize("kind", KINDS)
def test_the_counter_in_each_store(kind):
    store = make(kind)
    assert store.model_calls_on("2026-12-24") == 0
    assert store.count_model_call("2026-12-24") == 1 and store.count_model_call("2026-12-24") == 2
    assert store.model_calls_on("2026-12-24") == 2 and store.model_calls_on("2026-12-25") == 0
