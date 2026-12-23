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
    assert len(rows) == 30
    assert {r["group"] for r in rows} == {"Prioritization", "Customer discovery", "Interview preparation", "Strategy",
                                          "Writing a PRD", "Spot the flaw", "Stakeholders", "Metrics and success",
                                          "Reading experiments"}
    kinds = {r["id"].split(".")[0]: r["kind"] for r in rows}
    assert kinds == {"prio": "prioritization", "disc": "interview", "int": "mock", "str": "strategy",
                     "prd": "prd", "crit": "critique", "stk": "pushback", "met": "metrics", "exp": "experiment"}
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
    assert all(s["first"] is True for s in out["scores"])  # the 30% was only a starting guess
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
    shared = MemoryStore()
    llm1 = FakeLLM(case_script())
    one = TestClient(create_app(shared, lambda: llm1))
    sid = one.post("/api/learners/a/practice/case").json()["scenario_id"]
    llm2 = FakeLLM([grade(["prio.tradeoffs", "prio.evidence_weighting", "prio.effort_estimation", "prio.saying_no"], "retention first")])
    two = TestClient(create_app(shared, lambda: llm2))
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


# ---- goal, mock interview, progress, history ------------------------------
MOCK = {"setting": "A 50-person B2B SaaS company; the interviewer is the head of product.",
        "opening_question": "Tell me about a feature you decided not to build.",
        "private": "Strong: names the data, the cost, the stakeholder. Probe: what happened to churn?"}


def test_goal_roundtrip_and_validation():
    c = client()
    assert c.get("/api/learners/a/goal").json()["goal"] is None
    assert c.put("/api/learners/a/goal", json={"role": " "}).status_code == 422
    assert c.put("/api/learners/a/goal", json={"role": "Senior PM", "interview_date": "2001-01-01"}).status_code == 422
    future = (now() + timedelta(days=21)).date().isoformat()
    out = c.put("/api/learners/a/goal", json={"role": "Senior PM", "level": "Senior", "interview_date": future}).json()
    assert out["goal"]["role"] == "Senior PM" and out["days_left"] == 21
    assert c.delete("/api/learners/a/goal").json()["goal"] is None


def test_removing_a_goal_keeps_scores_and_history():
    c = client()
    future = (now() + timedelta(days=21)).date().isoformat()
    c.put("/api/learners/a/goal", json={"role": "Senior PM", "interview_date": future})
    before = c.get("/api/learners/a/progress").json()["skills"]
    out = c.delete("/api/learners/a/goal").json()
    assert out["goal"] is None and out["days_left"] is None
    after = c.get("/api/learners/a/progress").json()["skills"]
    assert [(s["id"], s["mastery"], s["evidence"]) for s in after] == [(s["id"], s["mastery"], s["evidence"]) for s in before]
    assert c.delete("/api/learners/a/goal").status_code == 200  # removing twice is harmless


def test_goal_keeps_practice_days_minutes_and_general_focus():
    c = client()
    g = c.put("/api/learners/a/goal", json={"role": "Senior PM"}).json()["goal"]
    assert g["focus"] == "interview" and g["days"] == [0, 1, 2, 3, 4] and g["minutes"] == 20
    g = c.put("/api/learners/a/goal", json={"role": "Senior PM", "days": [6, 2, 2], "minutes": 30}).json()["goal"]
    assert g["days"] == [2, 6] and g["minutes"] == 30
    assert c.put("/api/learners/a/goal", json={"role": "PM", "days": []}).status_code == 422
    assert c.put("/api/learners/a/goal", json={"role": "PM", "days": [7]}).status_code == 422
    assert c.put("/api/learners/a/goal", json={"role": "PM", "minutes": 15}).status_code == 422
    assert c.put("/api/learners/a/goal", json={"role": "PM", "focus": "other"}).status_code == 422
    # general skills: no role needed, no interview date kept, and interview skills stay hidden
    future = (now() + timedelta(days=21)).date().isoformat()
    out = c.put("/api/learners/a/goal", json={"role": "", "focus": "general", "interview_date": future}).json()
    assert out["goal"]["role"] == "General skills" and out["goal"]["interview_date"] == "" and out["days_left"] is None
    today = c.get("/api/learners/a/today").json()
    assert today["has_goal"] is False and not today["pick"]["interview_only"]


def test_mock_interview_runs_five_answers_then_grades_and_lands_in_history():
    store = MemoryStore()
    llm = FakeLLM([text(json.dumps(MOCK)), text(json.dumps({"verified": True, "notes": "ok"}))])
    c = TestClient(create_app(store, lambda: llm))
    c.put("/api/learners/a/goal", json={"role": "Senior PM, B2B SaaS"})
    start = c.post("/api/learners/a/mock?kind=behavioral").json()
    assert start["public"]["opening_question"] == MOCK["opening_question"]
    assert "Probe" not in json.dumps(start)
    sid = start["scenario_id"]
    # grading before five answers is refused
    assert c.post(f"/api/learners/a/mock/{sid}/finish").status_code == 409
    answers = [f"I cut the reporting module because only three of forty accounts used it, take {i}." for i in range(5)]
    for i, a in enumerate(answers):
        llm.script = [text("What happened to churn afterwards?")]
        r = c.post(f"/api/learners/a/mock/{sid}/answer", json={"answer": a})
        assert r.status_code == 200, r.text
        assert r.json()["done"] is (i == 4)
    assert c.post(f"/api/learners/a/mock/{sid}/answer", json={"answer": "one more"}).status_code == 409
    llm.script = [grade(list(__import__("pm_tutor.skills", fromlist=["RUBRICS"]).RUBRICS["mock_interview"]),
                        "only three of forty accounts used it")]
    done = c.post(f"/api/learners/a/mock/{sid}/finish").json()
    assert len(done["transcript"]) == 5 and len(done["scores"]) == 4
    assert all(s["after"] > s["before"] for s in done["scores"])
    assert c.post(f"/api/learners/a/mock/{sid}/finish").status_code == 409  # already graded
    hist = c.get("/api/learners/a/history").json()["sessions"]
    assert len(hist) == 1 and hist[0]["type"] == "mock_interview" and len(hist[0]["scores"]) == 4
    prog = c.get("/api/learners/a/progress").json()
    assert prog["sessions_week"] == 1 and prog["sessions_30d"] == 1
    assert prog["strongest"]["mastery"] > 30
    assert all("last_practiced" in r and "next_review" in r for r in prog["skills"])


def test_mock_is_written_and_checked_for_the_company_style():
    llm = FakeLLM([text(json.dumps(MOCK)), text(json.dumps({"verified": True, "notes": "ok"}))])
    c = TestClient(create_app(MemoryStore(), lambda: llm))
    c.put("/api/learners/a/goal", json={"role": "PM", "level": "Senior", "company_style": "Startup"})
    start = c.post("/api/learners/a/mock?kind=behavioral").json()
    writer, checker = llm.calls[0], llm.calls[1]
    assert "Level: Senior" in writer["system"] and "early-stage startup" in writer["system"]
    assert "company_style" in checker["messages"][0]["content"]
    assert start["public"]["company_style"] == "Startup"
    llm.script = [text("What did you give up?")]
    c.post(f"/api/learners/a/mock/{start['scenario_id']}/answer", json={"answer": "I shipped a manual version first."})
    assert "Startup" in llm.calls[-1]["messages"][0]["content"]


def test_mock_without_a_company_style_says_so_and_stores_none():
    llm = FakeLLM([text(json.dumps(MOCK)), text(json.dumps({"verified": True, "notes": "ok"}))])
    c = TestClient(create_app(MemoryStore(), lambda: llm))
    start = c.post("/api/learners/a/mock?kind=behavioral").json()
    assert "Company style: not stated" in llm.calls[0]["system"]
    assert "company_style" not in start["public"]


def test_mock_rejects_unknown_kind_and_other_learners():
    c = client(lambda: FakeLLM([]))
    assert c.post("/api/learners/a/mock?kind=nonsense").status_code == 422
    assert c.post("/api/learners/a/mock/nope/answer", json={"answer": "x"}).status_code == 404


def test_progress_and_history_are_empty_for_a_new_learner():
    c = client()
    assert c.get("/api/learners/a/history").json() == {"sessions": []}
    p = c.get("/api/learners/a/progress").json()
    assert p["sessions_30d"] == 0 and p["strongest"] is None and len(p["skills"]) == 30


def test_sample_case_is_graded_once_signed_in_and_counts_as_a_session():
    store = MemoryStore()
    llm = FakeLLM([])
    c = TestClient(create_app(store, lambda: llm))
    assert c.post("/api/learners/a/practice/sample", json={"answer": "  "}).status_code == 422
    llm.script = [grade(["prio.tradeoffs", "prio.evidence_weighting", "prio.effort_estimation", "prio.saying_no"],
                        "I would ship CSV export first")]
    r = c.post("/api/learners/a/practice/sample", json={"answer": "I would ship CSV export first because it is one week and has 11 tickets."})
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["answer_key"]["top3"] == ["c", "a", "b"] and len(out["scores"]) == 4
    assert store.get_learner("a")["skills"]["prio.tradeoffs"]["evidence_count"] == 1
    assert c.get("/api/learners/a/history").json()["sessions"][0]["title"] == "Two engineers, three requests"


# ---- the chat survives across server instances ---------------------------
def test_chat_continues_on_a_second_instance_that_shares_the_store():
    store = MemoryStore()
    one = FakeLLM([text("Hello Sam"), text("Fine, ranking next")])
    two = FakeLLM([text("Welcome back, you said hi earlier")])
    a = TestClient(create_app(store, lambda: one))
    b = TestClient(create_app(store, lambda: two))      # a different instance, same database
    assert a.post("/api/learners/a/chat", json={"text": "hi"}).json() == {"reply": "Hello Sam"}
    assert b.post("/api/learners/a/chat", json={"text": "next"}).json()["reply"].startswith("Welcome back")
    seen = [m["content"] for m in two.calls[0]["messages"] if isinstance(m["content"], str)]
    assert seen == ["hi", "next"]                      # instance two saw instance one's turn
    assert len([s for k, s in store.sessions.items() if k[0] == "a"]) == 1  # one session, not two


def test_ending_the_chat_clears_it_so_the_next_message_starts_fresh():
    store = MemoryStore()
    llm = FakeLLM([text("Hello"), text("summary of the session"), text("A fresh start")])
    c = TestClient(create_app(store, lambda: llm))
    c.post("/api/learners/a/chat", json={"text": "hi"})
    assert store.load_chat("a") is not None
    assert c.post("/api/learners/a/end").json() == {"ok": True}
    assert store.load_chat("a") is None
    c.post("/api/learners/a/chat", json={"text": "again"})
    assert [m["content"] for m in llm.calls[-1]["messages"] if isinstance(m["content"], str)] == ["again"]


def test_ending_with_no_chat_does_nothing():
    c = client(lambda: FakeLLM([]))
    assert c.post("/api/learners/a/end").json() == {"ok": True}


def test_a_failed_turn_leaves_the_saved_chat_as_it_was():
    store = MemoryStore()
    llm = FakeLLM([text("Hello")])
    c = TestClient(create_app(store, lambda: llm), raise_server_exceptions=False)
    c.post("/api/learners/a/chat", json={"text": "hi"})
    before = store.load_chat("a")
    llm.script = []                                    # the model call now fails mid-turn
    assert c.post("/api/learners/a/chat", json={"text": "broken"}).status_code == 500
    assert store.load_chat("a") == before
