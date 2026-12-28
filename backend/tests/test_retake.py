"""Retakes: a copy of a graded case that never moves mastery, with a compact log of every attempt."""
import json

import pytest
from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.practice import KEEP_LATEST, MAX_ATTEMPTS
from pm_tutor.skills import RUBRICS
from pm_tutor.store import now
from tests import stores
from tests.fake_llm import NUMBERS_OK, FakeLLM, text

OK = text(json.dumps({"verified": True, "notes": "fine"}))
CASE = {"title": "A free tier from a rival", "context": "Churn is 2.1% a month.", "question": "Do you respond?",
        "strong_points": ["commits to one option"], "pitfalls": ["lists options only"]}
MY = "I would commit to a lighter plan because the churn numbers are small, and I would not match the free tier."


def grade(score):
    return text(json.dumps({"scores": [{"skill": s, "score": score, "quote": "commit to a lighter plan", "reason": "ok"}
                                       for s in RUBRICS["strategy"]], "feedback": "Clear."}))


@pytest.fixture(params=stores.KINDS)
def env(request):
    store = stores.make(request.param)
    llm = FakeLLM([])
    return TestClient(create_app(store, lambda: llm)), llm, store


def first_case(c, llm, score=2):
    llm.script = [text(json.dumps(CASE)), NUMBERS_OK, OK]
    sid = c.post("/api/learners/a/practice/case?kind=strategy").json()["scenario_id"]
    llm.script = [grade(score)]
    r = c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": MY})
    assert r.status_code == 200, r.text
    return sid, r.json()


def history(c):
    return c.get("/api/learners/a/history").json()["sessions"]


def retake(c, llm, gid, score):
    r = c.post(f"/api/learners/a/practice/retake/{gid}")
    assert r.status_code == 200, r.text
    llm.script = [grade(score)]
    done = c.post(f"/api/learners/a/practice/{r.json()['scenario_id']}/submit", json={"answer": MY})
    assert done.status_code == 200, done.text
    return r.json(), done.json()


def mastery(store):
    return {k: (v["mastery"], v["evidence_count"], v["next_review"]) for k, v in store.get_learner("a")["skills"].items()}


def test_a_retake_copies_the_case_without_a_model_call_and_never_moves_mastery(env):
    c, llm, store = env
    sid, _ = first_case(c, llm)
    gid = history(c)[0]["id"]
    after_first = mastery(store)
    llm.script = []  # any model call would raise
    r = c.post(f"/api/learners/a/practice/retake/{gid}").json()
    assert r["scenario_id"] != sid and r["public"]["title"] == CASE["title"] and r["retake"]["attempt_no"] == 2
    assert "strong_points" not in r["public"]
    llm.script = [grade(4)]
    out = c.post(f"/api/learners/a/practice/{r['scenario_id']}/submit", json={"answer": MY}).json()
    assert out["retake"] == {"attempt_no": 2, "first": out["retake"]["first"], "previous": out["retake"]["first"]}
    assert all(s["before"] == s["after"] for s in out["scores"])
    assert mastery(store) == after_first  # same mastery, evidence count and review dates


def test_history_groups_attempts_by_case_and_progress_reports_gains(env):
    c, llm, store = env
    first_case(c, llm, score=2)
    retake(c, llm, history(c)[0]["id"], 4)
    rows = history(c)
    assert len(rows) == 1
    row = rows[0]
    assert row["attempt_no"] == 2 and row["first_avg"] == 2.0 and row["can_retake"] is True
    assert [a["avg"] for a in row["attempts"]] == [2.0, 4.0] and [f["no"] for f in row["full"]] == [1, 2]
    gains = c.get("/api/learners/a/progress").json()["gains"]
    assert gains and all(g["first"] == 2.0 and g["latest"] == 4.0 and g["delta"] == 2.0 for g in gains)


def test_only_the_first_and_latest_three_attempts_keep_their_detail(env):
    c, llm, store = env
    sid, _ = first_case(c, llm, score=1)
    for score in (2, 3, 3, 4, 5):  # attempts 2 to 6
        retake(c, llm, history(c)[0]["id"], score)
    row = history(c)[0]
    assert [a["no"] for a in row["attempts"]] == [1, 2, 3, 4, 5, 6]
    assert [a["detail"] for a in row["attempts"]] == [True, False, False, True, True, True]
    assert [a["avg"] for a in row["attempts"]] == [1.0, 2.0, 3.0, 3.0, 4.0, 5.0]  # the trend survives
    assert [f["no"] for f in row["full"]] == [1, 4, 5, 6] and len(row["full"]) == 1 + KEEP_LATEST
    root = store.get_scenario(sid)
    for a in root["attempts"][1:3]:
        assert a["purged"] and store.get_grade("a", a["grade_id"]) is None and store.get_scenario(a["scenario_id"]) is None
    assert store.get_grade("a", root["attempts"][0]["grade_id"]) is not None  # the first attempt is pinned


def test_a_failed_delete_is_retried_on_the_next_retake(env):
    c, llm, store = env
    sid, _ = first_case(c, llm)
    real = store.delete_grade
    store.delete_grade = lambda *a: (_ for _ in ()).throw(RuntimeError("down"))
    for _ in range(4):
        retake(c, llm, history(c)[0]["id"], 3)
    assert not store.get_scenario(sid)["attempts"][1]["purged"]  # marked summary-only, not yet deleted
    assert [f["no"] for f in history(c)[0]["full"]] == [1, 3, 4, 5]  # and no longer shown as detail
    store.delete_grade = real
    retake(c, llm, history(c)[0]["id"], 3)
    assert all(a["purged"] for a in store.get_scenario(sid)["attempts"][1:3])


def test_attempts_stop_at_the_cap(env):
    c, llm, store = env
    first_case(c, llm)
    for _ in range(MAX_ATTEMPTS - 1):
        retake(c, llm, history(c)[0]["id"], 3)
    row = history(c)[0]
    assert row["attempt_no"] == MAX_ATTEMPTS and row["can_retake"] is False and len(row["full"]) == 4
    r = c.post(f"/api/learners/a/practice/retake/{row['id']}")
    assert r.status_code == 409 and "new case" in r.json()["detail"]


def test_a_case_graded_before_retakes_existed_becomes_attempt_one(env):
    c, llm, store = env
    sid, _ = first_case(c, llm, score=2)
    root = store.get_scenario(sid)
    root.pop("attempts")
    store.update_scenario(sid, attempts=None)  # as if graded by an older version
    assert history(c)[0]["attempts"][0]["no"] == 1
    _, out = retake(c, llm, history(c)[0]["id"], 5)
    assert out["retake"]["attempt_no"] == 2 and out["retake"]["first"]
    assert [a["avg"] for a in history(c)[0]["attempts"]] == [2.0, 5.0]


def test_only_your_own_written_cases_can_be_retaken(env):
    c, llm, store = env
    first_case(c, llm)
    gid = history(c)[0]["id"]
    assert c.post("/api/learners/other/practice/retake/" + gid).status_code == 404
    assert c.post("/api/learners/a/practice/retake/nope").status_code == 404
    sc = store.create_scenario({"type": "mock_interview", "learner_id": "a", "public": {"kind": "behavioral"}, "private": {}, "transcript": []})
    g = store.create_grade("a", {"scenario_id": sc, "scores": [], "feedback": "", "applied": True, "created_at": now()})
    assert c.post(f"/api/learners/a/practice/retake/{g}").status_code == 422
    assert [r for r in history(c) if r["id"] == g][0]["can_retake"] is False


def test_activity_lists_every_attempt_and_marks_the_first(env):
    c, llm, _ = env
    first_case(c, llm, score=2)
    retake(c, llm, history(c)[0]["id"], 4)
    rows = sorted(c.get("/api/learners/a/activity").json()["attempts"], key=lambda r: r["at"])
    assert [(r["type"], r["first"], set(r["scores"].values())) for r in rows] == [("strategy", True, {2}), ("strategy", False, {4})]
    assert set(rows[0]) == {"at", "type", "first", "scores"}
    assert c.get("/api/learners/other/activity").json() == {"attempts": []}


def test_activity_is_not_cut_to_the_history_page(env):
    c, _, store = env
    for _ in range(55):
        sc = store.create_scenario({"type": "strategy", "learner_id": "a", "public": {}, "private": {}})
        store.create_grade("a", {"scenario_id": sc, "scores": [], "feedback": "", "applied": True, "created_at": now()})
    assert len(history(c)) == 50
    assert len(c.get("/api/learners/a/activity").json()["attempts"]) == 55


def test_a_revision_keeps_mastery_and_gains_and_reports_the_scores_before(env):
    c, llm, store = env
    sid, _ = first_case(c, llm, score=2)
    after_first = mastery(store)
    llm.script = []  # any model call would raise
    r = c.post(f"/api/learners/a/practice/{sid}/revise").json()
    assert r["scenario_id"] != sid and r["public"]["title"] == CASE["title"]
    assert [t["score"] for t in r["revision"]["tips"]] == [2] * len(RUBRICS["strategy"])
    llm.script = [grade(4)]
    out = c.post(f"/api/learners/a/practice/{r['scenario_id']}/submit", json={"answer": MY}).json()
    assert set(out["revision"]["before"].values()) == {2} and "retake" not in out
    assert mastery(store) == after_first
    assert [a["revision"] for a in history(c)[0]["attempts"]] == [False, True]
    assert c.get("/api/learners/a/progress").json()["gains"] == []
    # a later retake compares with real tries only, not the revision
    _, done = retake(c, llm, history(c)[0]["id"], 3)
    assert set(done["retake"]["previous"].values()) == {2}
    gains = c.get("/api/learners/a/progress").json()["gains"]
    assert gains and all(g["latest"] == 3.0 for g in gains)


def test_only_a_graded_case_of_your_own_can_be_revised(env):
    c, llm, _ = env
    sid, _ = first_case(c, llm)
    assert c.post(f"/api/learners/b/practice/{sid}/revise").status_code == 404
    assert c.post("/api/learners/a/practice/nope/revise").status_code == 404


def test_a_retake_starts_with_an_empty_coach_thread(env):
    c, llm, store = env
    sid, _ = first_case(c, llm)
    llm.script = [text("The key wanted the churn assumption.")]
    assert c.post("/api/learners/a/coach", json={"text": "Why 2?", "sid": sid}).status_code == 200
    new = c.post(f"/api/learners/a/practice/retake/{history(c)[0]['id']}").json()["scenario_id"]
    assert c.get(f"/api/learners/a/coach?sid={new}").json()["messages"] == []
    revised = c.post(f"/api/learners/a/practice/{sid}/revise").json()["scenario_id"]
    assert c.get(f"/api/learners/a/coach?sid={revised}").json()["messages"] == []
