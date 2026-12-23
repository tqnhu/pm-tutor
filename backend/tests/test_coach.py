"""The coach dock: context built on the server, hint ladder, locks, daily cap, saved threads."""
import json

from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.skills import RUBRICS
from pm_tutor.store import MemoryStore
from tests.fake_llm import NUMBERS_OK, FakeLLM, text
from tests.test_new_cases import CASES, MY, OK, PUSH, grade


def setup(script, store=None):
    llm = FakeLLM(script)
    store = store or MemoryStore()
    return TestClient(create_app(store, lambda: llm)), llm, store


def new_case(c, llm, kind="strategy"):
    llm.script = [text(json.dumps(CASES[kind])), *([NUMBERS_OK] if kind == "strategy" else []), OK]
    return c.post(f"/api/learners/a/practice/case?kind={kind}").json()["scenario_id"]


def test_before_submit_the_model_never_sees_the_answer_key_and_hints_get_deeper():
    c, llm, _ = setup([])
    sid = new_case(c, llm)
    llm.calls.clear()
    llm.script = [text("What would you need to know first?"), text("Name the churn assumption, like a runway estimate.")]
    r1 = c.post("/api/learners/a/coach", json={"text": "Where do I start?", "sid": sid, "draft": "my draft"}).json()
    r2 = c.post("/api/learners/a/coach", json={"text": "Still stuck", "sid": sid, "draft": "my draft"}).json()
    assert (r1["hint"], r2["hint"]) == (1, 2) and r2["asks"] == 2 and r2["left_today"] == 18
    for call in llm.calls:
        assert "strong_points" not in call["system"] and "names the churn assumption" not in call["system"]
        assert "my draft" in call["system"]
    assert "hint 1" in llm.calls[0]["system"] and "hint 2" in llm.calls[1]["system"]
    assert len(llm.calls[1]["messages"]) == 3  # first question, first reply, second question
    saved = c.get(f"/api/learners/a/coach?sid={sid}").json()
    assert saved["asks"] == 2 and len(saved["messages"]) == 4 and saved["phase"] == "case" and saved["locked"] is None


def test_after_grading_the_coach_sees_the_key_the_answer_and_the_score():
    c, llm, _ = setup([])
    sid = new_case(c, llm)
    llm.script = [grade("strategy", "commit to a lighter plan")]
    assert c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": MY}).status_code == 200
    llm.script = [text("You quoted the churn number but did not say what you give up.")]
    r = c.post("/api/learners/a/coach", json={"text": "Why 4?", "sid": sid})
    assert r.status_code == 200 and r.json()["phase"] == "feedback" and r.json()["hint"] is None
    system = llm.calls[-1]["system"]
    assert "names the churn assumption" in system and MY in system and "Clear. Name the trade-off." in system
    assert c.get("/api/learners/a/history").json()["sessions"][0]["coach_asks"] == 1


def test_coach_is_locked_during_graded_conversations_and_opens_after_the_score():
    c, llm, _ = setup([])
    llm.script = [text(json.dumps(PUSH)), OK]
    sid = c.post("/api/learners/a/pushback").json()["scenario_id"]
    r = c.post("/api/learners/a/coach", json={"text": "Help", "sid": sid})
    assert r.status_code == 409 and "after your score" in r.json()["detail"]
    assert c.get(f"/api/learners/a/coach?sid={sid}").json()["locked"]
    assert llm.script == []  # no model call was made for the locked ask


def test_plan_questions_use_the_goal_and_a_thread_on_the_learner():
    c, llm, _ = setup([])
    c.put("/api/learners/a/goal", json={"role": "Senior PM", "interview_date": "2099-01-01"})
    llm.script = [text("Do a short review today.")]
    r = c.post("/api/learners/a/coach", json={"text": "I only have 15 minutes", "plan": "Mon: mock interview"})
    assert r.status_code == 200 and r.json()["phase"] == "plan" and r.json()["hint"] is None
    assert "Senior PM" in llm.calls[-1]["system"] and "Mon: mock interview" in llm.calls[-1]["system"]
    assert c.get("/api/learners/a/coach").json()["asks"] == 1


def test_daily_cap_blank_and_long_questions_and_someone_elses_case(monkeypatch):
    monkeypatch.setenv("COACH_DAILY_CAP", "1")
    c, llm, _ = setup([text("ok")])
    assert c.post("/api/learners/a/coach", json={"text": " "}).status_code == 422
    assert c.post("/api/learners/a/coach", json={"text": "x" * 501}).status_code == 422
    assert c.post("/api/learners/a/coach", json={"text": "hi"}).status_code == 200
    assert c.post("/api/learners/a/coach", json={"text": "again"}).status_code == 429
    assert c.get("/api/learners/a/coach").json()["left_today"] == 0
    llm.script = [text(json.dumps(CASES["strategy"])), NUMBERS_OK, OK]
    sid = c.post("/api/learners/b/practice/case?kind=strategy").json()["scenario_id"]
    assert c.post("/api/learners/a/coach", json={"text": "peek", "sid": sid}).status_code in (404, 429)
    monkeypatch.setenv("COACH_DAILY_CAP", "5")
    assert c.post("/api/learners/a/coach", json={"text": "peek", "sid": sid}).status_code == 404
