from datetime import timedelta

from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.store import MemoryStore, now
from tests.fake_llm import FakeLLM, text


def client(llm_factory=None):
    return TestClient(create_app(MemoryStore(), llm_factory))


def test_health():
    assert client().get("/api/health").json() == {"ok": True}


def test_skills_lists_all_with_groups():
    rows = client().get("/api/learners/a/skills").json()["skills"]
    assert len(rows) == 12
    assert {r["group"] for r in rows} == {"Prioritization", "Customer discovery", "Interview preparation"}
    assert all(r["mastery"] == 30 for r in rows)


def test_today_skips_interview_skills_without_a_goal():
    pick = client().get("/api/learners/a/today").json()
    assert pick["has_goal"] is False
    assert not pick["pick"]["interview_only"]


def test_due_requires_practice_and_a_past_review_date():
    store = MemoryStore()
    c = TestClient(create_app(store))
    l = store.get_learner("a")
    l["skills"]["prio.tradeoffs"].update(evidence_count=2, next_review=now() - timedelta(days=1))
    l["skills"]["prio.saying_no"].update(evidence_count=2, next_review=now() + timedelta(days=3))
    store.save_learner("a", l)
    due = [r["id"] for r in c.get("/api/learners/a/today").json()["due"]]
    assert due == ["prio.tradeoffs"]


def test_chat_503_without_model():
    def boom():
        raise RuntimeError("no credentials")
    assert client(boom).post("/api/learners/a/chat", json={"text": "start"}).status_code == 503


def test_chat_returns_reply():
    c = client(lambda: FakeLLM([text("Hello Sam")]))
    assert c.post("/api/learners/a/chat", json={"text": "start"}).json() == {"reply": "Hello Sam"}


# ---- practice -------------------------------------------------------------
import json

from tests.fake_llm import FakeLLM, text

CASE = {"title": "Q3 roadmap squeeze", "context": "Mid-size B2B SaaS, one squad, six weeks.",
        "items": [{"id": i, "name": f"Item {i}", "detail": f"Evidence for {i}."} for i in "abcdef"],
        "answer_key": {"top3": ["a", "c", "e"], "rationale": "Retention first."}}


def case_script(verified=True):
    return [text(json.dumps(CASE)),
            text(json.dumps({"top3": ["a", "c", "e"], "reasoning": "x", "problems": []})),
            text(json.dumps({"verified": verified, "notes": "fine" if verified else "item b contradicts item d"}))]


def grade(skills, quote):
    return text(json.dumps({"scores": [{"skill": s, "score": 4, "quote": quote, "reason": "ok"} for s in skills],
                            "feedback": "Good ranking. Name the trade-off."}))


def practice_client(script):
    llm = FakeLLM(script)
    return client(lambda: llm), llm


def test_case_hides_the_answer_key_and_stores_a_verified_scenario():
    c, _ = practice_client(case_script())
    r = c.post("/api/learners/a/practice/case")
    assert r.status_code == 200
    body = r.json()
    assert len(body["public"]["items"]) == 6
    assert "answer_key" not in json.dumps(body) and "Retention first" not in json.dumps(body)
    assert body["focus_skill"].startswith("prio.")


def test_case_retries_once_then_gives_up_with_502():
    c, _ = practice_client(case_script(False) + case_script(False))
    assert c.post("/api/learners/a/practice/case").status_code == 502


def test_case_rejects_malformed_model_output_then_recovers():
    bad = dict(CASE, items=CASE["items"][:3])
    c, _ = practice_client([text(json.dumps(bad))] + case_script())
    assert c.post("/api/learners/a/practice/case").status_code == 200


def test_submit_grades_applies_mastery_and_returns_before_after():
    store = MemoryStore()
    llm = FakeLLM(case_script())
    c = TestClient(create_app(store, lambda: llm))
    case = c.post("/api/learners/a/practice/case").json()
    ans = "I would ship a, c and e because retention beats the loud request."
    llm.script = [grade(["prio.tradeoffs", "prio.evidence_weighting", "prio.effort_estimation", "prio.saying_no"], "retention beats the loud request")]
    r = c.post(f"/api/learners/a/practice/{case['scenario_id']}/submit", json={"answer": ans})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["answer_key"]["top3"] == ["a", "c", "e"]
    assert all(s["after"] > s["before"] == 30 for s in out["scores"])
    assert store.get_learner("a")["skills"][out["scores"][0]["skill"]]["evidence_count"] == 1
    # a second submit of the same case is refused
    again = c.post(f"/api/learners/a/practice/{case['scenario_id']}/submit", json={"answer": ans})
    assert again.status_code == 409


def test_submit_rejects_empty_unknown_and_other_learners_cases():
    c, llm = practice_client(case_script())
    case = c.post("/api/learners/a/practice/case").json()
    sid = case["scenario_id"]
    assert c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": "  "}).status_code == 422
    assert c.post("/api/learners/a/practice/nope/submit", json={"answer": "x"}).status_code == 404
    assert c.post(f"/api/learners/b/practice/{sid}/submit", json={"answer": "x"}).status_code == 404
