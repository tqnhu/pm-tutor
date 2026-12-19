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


# ---- discovery interview ---------------------------------------------------
INTERVIEW = {"title": "Renewals at Northwind", "situation": "A 60-seat customer asked for a dashboard.",
             "persona_intro": "Dana runs customer ops.", "persona_facts": "Missed two renewals in March because the date lived in a spreadsheet.",
             "stated_request": "A bigger dashboard", "underlying_problem": "Renewal dates are tracked by hand and slip."}


def interview_script(verified=True):
    return [text(json.dumps(INTERVIEW)), text(json.dumps({"verified": verified, "notes": "ok" if verified else "leaks"}))]


def interview_case(c):
    return c.post("/api/learners/a/practice/case?kind=interview").json()


def test_interview_case_hides_private_facts():
    c, _ = practice_client(interview_script())
    body = interview_case(c)
    assert body["type"] == "interview" and body["focus_skill"].startswith("disc.")
    dumped = json.dumps(body)
    assert "Missed two renewals" not in dumped and "underlying_problem" not in dumped


def test_unknown_kind_is_422():
    c, _ = practice_client([])
    assert c.post("/api/learners/a/practice/case?kind=nope").status_code == 422


def test_ask_then_submit_reveals_the_underlying_problem():
    store = MemoryStore()
    llm = FakeLLM(interview_script())
    c = TestClient(create_app(store, lambda: llm))
    sid = interview_case(c)["scenario_id"]
    # submitting before asking anything is refused
    assert c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": "x"}).status_code == 422
    llm.script = [text("We lost two renewals in March.")]
    r = c.post(f"/api/learners/a/practice/{sid}/ask", json={"question": "Tell me about the last renewal."})
    assert r.json() == {"answer": "We lost two renewals in March.", "questions_left": 9}
    summary = "They lose renewals because dates are tracked by hand."
    llm.script = [grade(["disc.open_questions", "disc.avoid_leading", "disc.follow_up", "disc.problem_vs_solution"], "Tell me about the last renewal.")]
    out = c.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": summary}).json()
    assert out["type"] == "interview"
    assert out["answer_key"]["underlying_problem"].startswith("Renewal dates")


def test_ask_rejects_prioritization_cases_and_empty_questions():
    c, _ = practice_client(case_script())
    sid = c.post("/api/learners/a/practice/case").json()["scenario_id"]
    assert c.post(f"/api/learners/a/practice/{sid}/ask", json={"question": "hi"}).status_code == 422
    assert c.post(f"/api/learners/a/practice/{sid}/ask", json={"question": " "}).status_code == 422


def test_case_made_on_one_instance_can_be_submitted_on_another_with_a_shared_store():
    from tests.test_store import FakeRedis
    from pm_tutor.store import RedisStore
    shared = FakeRedis()
    llm1 = FakeLLM(case_script())
    one = TestClient(create_app(RedisStore(shared), lambda: llm1))
    sid = one.post("/api/learners/a/practice/case").json()["scenario_id"]
    llm2 = FakeLLM([grade(["prio.tradeoffs", "prio.evidence_weighting", "prio.effort_estimation", "prio.saying_no"], "retention first")])
    two = TestClient(create_app(RedisStore(shared), lambda: llm2))
    r = two.post(f"/api/learners/a/practice/{sid}/submit", json={"answer": "Why: retention first because accounts could leave."})
    assert r.status_code == 200, r.text
    assert two.get("/api/learners/a/skills").json()["skills"][0]["mastery"] > 30


def test_static_web_is_served_after_api_routes(tmp_path, monkeypatch):
    (tmp_path / "index.html").write_text("<h1>web</h1>")
    monkeypatch.setenv("PM_TUTOR_WEB_DIR", str(tmp_path))
    from fastapi.testclient import TestClient
    from pm_tutor.api import create_app
    c = TestClient(create_app())
    assert "web" in c.get("/").text
    assert c.get("/api/health").json()


def secured():
    def verify(token):
        if token == "good-a":
            return "a"
        raise ValueError("bad token")
    return TestClient(create_app(MemoryStore(), verifier=verify))


def test_login_required_when_enabled():
    c = secured()
    assert c.get("/api/health").status_code == 200
    assert c.get("/api/learners/a/skills").status_code == 401
    assert c.get("/api/learners/a/skills", headers={"Authorization": "Bearer nope"}).status_code == 401


def test_token_only_opens_its_own_learner():
    c = secured()
    h = {"Authorization": "Bearer good-a"}
    assert c.get("/api/learners/a/skills", headers=h).status_code == 200
    assert c.get("/api/learners/b/skills", headers=h).status_code == 403
    assert c.post("/api/learners/b/end", headers=h).status_code == 403
