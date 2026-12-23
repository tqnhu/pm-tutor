"""Strategy, PRD, spot-the-flaw and stakeholder pushback, through the API with a scripted model."""
import json

from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.skills import RUBRICS
from pm_tutor.store import MemoryStore
from tests.fake_llm import NUMBERS_OK, FakeLLM, text

OK = text(json.dumps({"verified": True, "notes": "fine"}))
BAD = text(json.dumps({"verified": False, "notes": "the numbers contradict each other"}))

CASES = {
    "strategy": {"title": "A free tier from a rival", "context": "Churn is 2.1% a month.", "question": "Do you respond?",
                 "strong_points": ["commits to one option", "names the churn assumption"], "pitfalls": ["lists options only"]},
    "prd": {"title": "Reminders", "request": "Customers keep asking for reminders.", "context": "3 tickets.",
            "strong_points": ["states the problem first"], "pitfalls": ["builds what was asked"]},
    "critique": {"title": "A checkout test", "intro": "A team tested a new page.", "artifact": "B won in 3 days during a sale.",
                 "flaws": [{"flaw": "ran during a sale", "why": "traffic was unusual"}], "fix_ideas": ["run two full weeks"]},
    "metrics": {"title": "Reorder last meal", "context": "18% of weekly users order twice.", "change": "A one-tap reorder button ships next week.",
                "strong_points": ["counts repeat orders per user"], "pitfalls": ["counts button taps"]},
}
PUSH = {"title": "You cut bulk import", "stakeholder_name": "Priya", "stakeholder_role": "Head of Sales",
        "situation": "Bulk import was cut from the roadmap.", "opening_message": "Why was I not asked?",
        "private": "Two deals worth 180k depend on it."}
MY = "I would commit to a lighter plan because the churn numbers are small, and I would not match the free tier."


def grade(kind, quote):
    return text(json.dumps({"scores": [{"skill": s, "score": 4, "quote": quote, "reason": "ok"} for s in RUBRICS[kind]],
                            "feedback": "Clear. Name the trade-off."}))


def setup(script):
    llm = FakeLLM(script)
    return TestClient(create_app(MemoryStore(), lambda: llm)), llm


def test_each_text_case_hides_its_private_notes_then_grades_and_reveals_them():
    for kind in ("strategy", "prd", "critique", "metrics"):
        c, llm = setup([text(json.dumps(CASES[kind])), *([NUMBERS_OK] if kind == "strategy" else []), OK])
        r = c.post(f"/api/learners/a/practice/case?kind={kind}")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["type"] == kind and body["focus_skill"].startswith({"strategy": "str.", "prd": "prd.", "critique": "crit.", "metrics": "met."}[kind])
        assert not {"strong_points", "pitfalls", "flaws", "fix_ideas"} & set(body["public"])
        llm.script = [grade(kind, "commit to a lighter plan")]
        done = c.post(f"/api/learners/a/practice/{body['scenario_id']}/submit", json={"answer": MY})
        assert done.status_code == 200, done.text
        out = done.json()
        assert len(out["scores"]) == 3 and all(s["after"] > s["before"] for s in out["scores"])
        assert out["answer_key"] == {k: v for k, v in CASES[kind].items() if k not in body["public"]}
        assert c.post(f"/api/learners/a/practice/{body['scenario_id']}/submit", json={"answer": MY}).status_code == 409


def test_a_case_with_missing_parts_is_rewritten_once_then_refused():
    broken = {**CASES["strategy"], "strong_points": []}
    c, llm = setup([text(json.dumps(broken)), text(json.dumps(CASES["strategy"])), NUMBERS_OK, OK])
    assert c.post("/api/learners/a/practice/case?kind=strategy").status_code == 200
    c, _ = setup([text(json.dumps(broken)), text(json.dumps(broken))])
    assert c.post("/api/learners/a/practice/case?kind=strategy").status_code == 502


def test_a_case_that_fails_review_is_never_shown():
    c, _ = setup([text(json.dumps(CASES["prd"])), BAD, text(json.dumps(CASES["prd"])), BAD])
    assert c.post("/api/learners/a/practice/case?kind=prd").status_code == 502


def test_a_quote_that_is_not_the_learners_own_is_not_accepted():
    c, llm = setup([text(json.dumps(CASES["critique"])), OK])
    sid = c.post("/api/learners/a/practice/case?kind=critique").json()["scenario_id"]
    llm.script = [grade("critique", "ran during a sale"), grade("critique", "ran during a sale")]  # the case's words, not mine
    r = c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": "The test is too short and the sample is small."})
    assert r.status_code == 502


def test_pushback_is_a_four_reply_conversation_that_is_graded_at_the_end():
    c, llm = setup([text(json.dumps(PUSH)), OK])
    start = c.post("/api/learners/a/pushback")
    assert start.status_code == 200, start.text
    sid = start.json()["scenario_id"]
    assert start.json()["public"]["opening_message"] == "Why was I not asked?"
    assert "Two deals" not in json.dumps(start.json())
    assert start.json()["answers_left"] == 4
    assert c.post(f"/api/learners/a/mock/{sid}/finish").status_code == 409
    assert c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": MY}).status_code == 422  # not a one-shot case
    replies = [f"You are right, I should have asked you first. Which deals are waiting, take {i}?" for i in range(4)]
    for i, a in enumerate(replies):
        llm.script = [text("Acme and Northwind. Why not just do it?")]
        r = c.post(f"/api/learners/a/mock/{sid}/answer", json={"answer": a})
        assert r.status_code == 200, r.text
        assert r.json()["done"] is (i == 3)
    assert c.post(f"/api/learners/a/mock/{sid}/answer", json={"answer": "more"}).status_code == 409
    sent = json.dumps(llm.calls[2]["messages"])  # the stakeholder saw the manager's words, labelled
    assert "product_manager" in sent and "stakeholder" in sent
    llm.script = [grade("pushback", "Which deals are waiting")]
    done = c.post(f"/api/learners/a/mock/{sid}/finish").json()
    assert done["type"] == "pushback" and len(done["transcript"]) == 4 and len(done["scores"]) == 3
    hist = c.get("/api/learners/a/history").json()["sessions"]
    assert hist[0]["title"] == "You cut bulk import" and hist[0]["type"] == "pushback"


def test_the_chat_tutor_only_picks_the_skills_it_can_run():
    from pm_tutor.tools import Tools
    store = MemoryStore()
    learner = store.get_learner("a")
    for k in learner["skills"]:
        learner["skills"][k]["mastery"] = 0.9 if k.split(".")[0] in ("prio", "disc", "int") else 0.1
    store.save_learner("a", learner)
    pick = Tools(store, None, "a", "s")._t_pick_next_activity()
    assert pick["focus_skill"].split(".")[0] in ("prio", "disc")
    assert Tools(store, None, "a", "s")._t_pick_next_activity(focus_type="strategy")["type"] == "strategy"


def test_progress_counts_mocks_by_kind_for_the_plan():
    store = MemoryStore()
    llm = FakeLLM([text(json.dumps({"setting": "s", "opening_question": "q?", "private": "p"})), OK])
    c = TestClient(create_app(store, lambda: llm))
    sid = c.post("/api/learners/a/mock?kind=metrics").json()["scenario_id"]
    for _ in range(5):
        llm.script = [text("Next?")]
        c.post(f"/api/learners/a/mock/{sid}/answer", json={"answer": "Weekly active teams, because that is where the value shows."})
    llm.script = [grade("mock_interview", "Weekly active teams")]
    assert c.post(f"/api/learners/a/mock/{sid}/finish").status_code == 200
    assert c.get("/api/learners/a/progress").json()["mocks"] == {"metrics": 1}


def test_a_strategy_case_whose_numbers_do_not_reconcile_is_refused_without_the_review_step():
    mismatch = text(json.dumps({"checks": [], "consistent": False,
                                "mismatch": "40,000 x 8% x $15,000 is $48M, not $12M ARR"}))
    c, llm = setup([text(json.dumps(CASES["strategy"])), mismatch,
                    text(json.dumps(CASES["strategy"])), mismatch])
    r = c.post("/api/learners/a/practice/case?kind=strategy")
    assert r.status_code == 502
    assert llm.script == []  # only the writer and the numbers check ran: no review call was made after a mismatch
