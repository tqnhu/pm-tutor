"""Requests that overlap: each starts a second one from inside the fake model, while the first is still waiting."""
import json
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient

from pm_tutor import store as store_module
from pm_tutor.api import create_app
from pm_tutor.practice import GRADING_SECONDS
from pm_tutor.skills import MAX_INTERVIEW_QUESTIONS, MAX_MOCK_ANSWERS, RUBRICS
from tests import stores
from tests.fake_llm import NUMBERS_OK, FakeLLM, text

OK = text(json.dumps({"verified": True, "notes": "fine"}))
CASE = {"title": "A free tier from a rival", "context": "Churn is 2.1% a month.", "question": "Do you respond?",
        "strong_points": ["commits to one option"], "pitfalls": ["lists options only"]}
TALK = {"title": "Exports", "situation": "An ops lead asks for exports.", "persona_intro": "Sam runs operations.",
        "persona_facts": "Missed a report on 3 May.", "stated_request": "Exports", "underlying_problem": "Late reports."}
MOCK = {"setting": "A B2B company.", "opening_question": "Tell me about a hard call.", "private": "Look for a trade-off."}
MY = "I would commit to a lighter plan because the churn numbers are small, and I would not match the free tier."
SAMPLE = "I would ship CSV export first because it is one week and has 11 tickets."


def grade(kind, quote):
    return text(json.dumps({"scores": [{"skill": s, "score": 4, "quote": quote, "reason": "ok"} for s in RUBRICS[kind]],
                            "feedback": "Clear."}))


@pytest.fixture(params=stores.KINDS)
def env(request):
    store = stores.make(request.param)
    llm = FakeLLM([])
    return TestClient(create_app(store, lambda: llm)), llm, store


def during(reply, request, seen):
    """A model reply that first makes `request`, as a second tap or a second device would."""
    def step(kwargs):
        seen.append(request())
        return reply
    return step


def evidence(store, kind):
    return {store.get_learner("a")["skills"][s]["evidence_count"] for s in RUBRICS[kind]}


def new_case(c, llm, kind="strategy", case=CASE):
    llm.script = [text(json.dumps(case)), *([NUMBERS_OK] if kind == "strategy" else []), OK]
    r = c.post(f"/api/learners/a/practice/case?kind={kind}")
    assert r.status_code == 200, r.text
    return r.json()["scenario_id"]


def submit(c, sid):
    return c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": MY})


def test_a_double_submit_is_graded_and_counted_once(env):
    c, llm, store = env
    sid, seen = new_case(c, llm), []
    llm.script = [during(grade("strategy", "commit to a lighter plan"), lambda: submit(c, sid), seen)]
    assert submit(c, sid).status_code == 200
    assert seen[0].status_code == 409 and "already being graded" in seen[0].json()["detail"]
    assert len(store.list_grades("a")) == 1 and evidence(store, "strategy") == {1}
    assert submit(c, sid).json()["detail"] == "That case was already submitted."


def test_a_failed_grade_frees_the_case(env):
    c, llm, store = env
    sid = new_case(c, llm)
    llm.script = [grade("strategy", "words never written")] * 2
    assert submit(c, sid).status_code == 502
    llm.script = [grade("strategy", "commit to a lighter plan")]
    assert submit(c, sid).status_code == 200 and evidence(store, "strategy") == {1}


def test_a_claim_left_by_a_dead_request_lapses(env, monkeypatch):
    c, llm, store = env
    sid = new_case(c, llm)
    assert store.claim("a", f"grade-{sid}", GRADING_SECONDS)  # the instance died before releasing it
    assert submit(c, sid).status_code == 409
    later = store_module.now() + timedelta(seconds=GRADING_SECONDS + 1)
    monkeypatch.setattr(store_module, "now", lambda: later)
    llm.script = [grade("strategy", "commit to a lighter plan")]
    assert submit(c, sid).status_code == 200


def test_two_retakes_graded_at_once_both_stay_on_record(env):
    c, llm, store = env
    sid = new_case(c, llm)
    llm.script = [grade("strategy", "commit to a lighter plan")]
    assert submit(c, sid).status_code == 200
    gid = c.get("/api/learners/a/history").json()["sessions"][0]["id"]
    one, two = (c.post(f"/api/learners/a/practice/retake/{gid}").json()["scenario_id"] for _ in range(2))
    seen = []
    llm.script = [during(grade("strategy", "commit to a lighter plan"), lambda: submit(c, two), seen),
                  grade("strategy", "commit to a lighter plan")]
    first = submit(c, one)
    assert first.status_code == 200 and seen[0].status_code == 200
    assert [a["no"] for a in store.get_scenario(sid)["attempts"]] == [1, 2, 3]
    assert first.json()["retake"]["attempt_no"] == 3


def test_a_double_mock_finish_is_graded_once(env):
    c, llm, store = env
    llm.script = [text(json.dumps(MOCK)), OK]
    sid = c.post("/api/learners/a/mock?kind=behavioral").json()["scenario_id"]
    for i in range(MAX_MOCK_ANSWERS):
        llm.script = [text("And then?")] if i < MAX_MOCK_ANSWERS - 1 else []
        assert c.post(f"/api/learners/a/mock/{sid}/answer", json={"answer": "We cut scope."}).status_code == 200
    finish, seen = lambda: c.post(f"/api/learners/a/mock/{sid}/finish"), []
    llm.script = [during(grade("mock_interview", "We cut scope"), finish, seen)]
    assert finish().status_code == 200 and seen[0].status_code == 409
    assert len(store.list_grades("a")) == 1 and evidence(store, "mock_interview") == {1}


def sample(c):
    return c.post("/api/learners/a/practice/sample", json={"answer": SAMPLE})


def test_the_sample_case_counts_once(env):
    c, llm, store = env
    seen = []
    llm.script = [during(grade("prioritization", "ship CSV export first"), lambda: sample(c), seen)]
    assert sample(c).status_code == 200 and seen[0].status_code == 409
    llm.script = []  # any model call would raise
    again = sample(c)
    assert again.status_code == 410 and "History" in again.json()["detail"]
    assert len(store.list_grades("a")) == 1 and evidence(store, "prioritization") == {1}


def test_the_sample_case_can_be_retried_when_grading_fails(env):
    c, llm, store = env
    llm.script = [grade("prioritization", "words never written")] * 2
    assert sample(c).status_code == 502
    llm.script = [grade("prioritization", "ship CSV export first")]
    assert sample(c).status_code == 200 and evidence(store, "prioritization") == {1}


def turns(store, sid):
    return [t["q"] for t in store.get_scenario(sid)["transcript"]]


@pytest.mark.parametrize("asked", [0, MAX_INTERVIEW_QUESTIONS - 1])
def test_overlapping_questions_do_not_overwrite_each_other(env, asked):
    c, llm, store = env
    sid = new_case(c, llm, "interview", TALK)

    def ask(q):
        return c.post(f"/api/learners/a/practice/{sid}/ask", json={"question": q})

    for i in range(asked):
        llm.script = [text("Yes.")]
        assert ask(f"q{i}").status_code == 200
    seen = []
    llm.script = [during(text("First."), lambda: ask("second"), seen), text("Second.")]
    late = ask("first")
    assert seen[0].status_code == 200 and late.status_code == 409 and "send again" in late.json()["detail"]
    assert turns(store, sid)[asked:] == ["second"]


@pytest.mark.parametrize("answered", [0, MAX_MOCK_ANSWERS - 1])
def test_overlapping_mock_answers_do_not_overwrite_each_other(env, answered):
    c, llm, store = env
    llm.script = [text(json.dumps(MOCK)), OK]
    sid = c.post("/api/learners/a/mock?kind=behavioral").json()["scenario_id"]

    def answer(a):
        return c.post(f"/api/learners/a/mock/{sid}/answer", json={"answer": a})

    for i in range(answered):
        llm.script = [text("And then?")]
        assert answer(f"a{i}").status_code == 200
    seen, last = [], answered == MAX_MOCK_ANSWERS - 1
    # the last answer makes no model call, so the overlap is started from the other request's side
    llm.script = [during(text("Why?"), lambda: answer("second"), seen), *([] if last else [text("How so?")])]
    if last:
        real = store.change_scenario

        def overlap(key, change):
            store.change_scenario = real
            seen.append(answer("second"))
            return real(key, change)

        store.change_scenario, llm.script = overlap, []
    late = answer("first")
    assert seen[0].status_code == 200 and late.status_code == 409
    assert [t["a"] for t in store.get_scenario(sid)["transcript"]][answered:] == ["second"]
