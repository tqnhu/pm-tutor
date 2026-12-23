import json

import pytest

from pm_tutor.loop import FALLBACK, Tutor
from pm_tutor.skills import RUBRICS, review_days, update_mastery
from pm_tutor.store import MemoryStore, now
from pm_tutor.tools import Tools

from .fake_llm import FakeLLM, text, tool

PRIO_PUBLIC = {"title": "Q3 backlog", "situation": "B2B SaaS, 40 customers",
               "items": [{"id": "a", "name": "SSO", "evidence": "5 enterprise tickets", "effort": "L"},
                         {"id": "b", "name": "Dark mode", "evidence": "1 loud customer", "effort": "S"},
                         {"id": "c", "name": "Export", "evidence": "12 tickets", "effort": "M"}]}
PRIO_PRIVATE = {"recommended_top3": ["c", "a", "b"], "reasoning": "...", "traps": ["b is loud, not common"]}
ANSWER = ("I would do Export first because twelve tickets beat one loud customer. "
          "SSO second even though it is large, and I would tell the dark mode requester no for now.")


def make_scenario(store, type_="prioritization", verified=True):
    return store.create_scenario({
        "type": type_, "skills": list(RUBRICS[type_]),
        "public": PRIO_PUBLIC if type_ == "prioritization" else {"title": "t", "situation": "s", "persona_intro": "p"},
        "private": PRIO_PRIVATE if type_ == "prioritization" else {"persona_facts": "f", "underlying_problem": "u"},
        "verified": verified, "verifier_notes": "", "learner_id": "me", "created_at": now(), "transcript": []})


def grade_json(quotes=None):
    q = quotes or {}
    skills = list(RUBRICS["prioritization"])
    scores = [5, 3, 1, 4]
    default_quotes = ["twelve tickets beat one loud customer", "SSO second", "even though it is large",
                      "tell the dark mode requester no"]
    return json.dumps({"scores": [
        {"skill": s, "score": sc, "quote": q.get(s, dq), "reason": "r"}
        for s, sc, dq in zip(skills, scores, default_quotes)], "feedback": "Good evidence use."})


# ---- rules -------------------------------------------------------------

def test_mastery_rule():
    assert update_mastery(0.3, 0, 5) == pytest.approx(0.65)   # first evidence: alpha 0.5
    assert update_mastery(0.5, 3, 5) == pytest.approx(0.625)  # later evidence: alpha 0.25
    assert update_mastery(0.3, 0, 1) == pytest.approx(0.15)
    assert review_days(0.65) == 9 and review_days(0.0) == 1 and review_days(1.0) == 14


# ---- full flow through the loop ----------------------------------------

def test_full_session_flow():
    store = MemoryStore()
    sid = lambda: next(iter(store.scenarios))
    gid = lambda: next(iter(store.grades))[1]
    llm = FakeLLM([
        tool("get_learner_state", {}),
        tool("pick_next_activity", {}),
        tool("create_scenario", {"type": "prioritization", "skills": list(RUBRICS["prioritization"]),
                                 "public": PRIO_PUBLIC, "private": PRIO_PRIVATE}),
        lambda kw: tool("verify_scenario", {"scenario_id": sid()}),
        text(json.dumps({"top3": ["c", "a", "b"], "reasoning": "x", "problems": []})),   # blind solve
        text(json.dumps({"verified": True, "notes": "consistent"})),                       # compare
        text("Here is your scenario: Q3 backlog ..."),
        lambda kw: tool("grade_answer", {"scenario_id": sid(), "learner_answer": ANSWER}),
        text(grade_json()),                                                                # grader
        lambda kw: tool("update_learner_state", {"grade_id": gid(), "misconceptions": [
            {"skill": "prio.effort_estimation", "note": "ignored effort of SSO"}]}),
        text("You wrote 'twelve tickets beat one loud customer' - strong evidence weighing."),
    ])
    tutor = Tutor(llm, store, "me")

    first = tutor.turn("start")
    assert first.startswith("Here is your scenario")
    assert store.scenarios[sid()]["verified"] is True

    second = tutor.turn(ANSWER)
    assert "twelve tickets" in second

    skills = store.learners["me"]["skills"]
    assert skills["prio.tradeoffs"]["mastery"] == pytest.approx(0.65)
    assert skills["prio.evidence_weighting"]["mastery"] == pytest.approx(0.40)
    assert skills["prio.effort_estimation"]["mastery"] == pytest.approx(0.15)
    assert skills["prio.saying_no"]["mastery"] == pytest.approx(0.525)
    assert skills["disc.open_questions"]["mastery"] == pytest.approx(0.3)   # untouched
    assert store.learners["me"]["misconceptions"][0]["seen_count"] == 1
    assert next(iter(store.grades.values()))["applied"] is True
    kinds = [e["kind"] for e in store.events[("me", tutor.session_id)]]
    assert kinds.count("tool_call") == 6 and kinds[0] == "learner" and kinds[-1] == "assistant"
    assert not llm.script, "every scripted model call should have been used"


def test_unverified_scenario_blocks_reply():
    store = MemoryStore()
    sid = lambda: next(iter(store.scenarios))
    llm = FakeLLM([
        tool("create_scenario", {"type": "prioritization", "skills": ["prio.tradeoffs"],
                                 "public": PRIO_PUBLIC, "private": PRIO_PRIVATE}),
        text("Here you go!"),                                                  # tries to reply unverified
        lambda kw: tool("verify_scenario", {"scenario_id": sid()}),
        text(json.dumps({"top3": ["c"], "reasoning": "x", "problems": []})),
        text(json.dumps({"verified": True, "notes": "ok"})),
        text("Verified scenario shown."),
    ])
    tutor = Tutor(llm, store, "me")
    assert tutor.turn("start") == "Verified scenario shown."
    notes = [m for m in tutor.messages if m["role"] == "user" and isinstance(m["content"], str)
             and m["content"].startswith("System note")]
    assert len(notes) == 1


def test_step_cap_returns_fallback():
    llm = FakeLLM([tool("get_learner_state", {}) for _ in range(12)])
    tutor = Tutor(llm, MemoryStore(), "me", max_steps=12)
    assert tutor.turn("start") == FALLBACK
    assert tutor.messages[-1]["role"] == "assistant" and len(llm.calls) == 12


def test_end_session_writes_summary():
    store = MemoryStore()
    tutor = Tutor(FakeLLM([text("Hi"), text("Practiced prioritization; weak on effort.")]), store, "me")
    tutor.turn("hello")
    tutor.end()
    assert "weak on effort" in store.learners["me"]["summary"]
    assert store.sessions[("me", tutor.session_id)]["ended_at"] is not None


# ---- tool-level behaviour ----------------------------------------------

def test_grader_regrades_when_quote_is_not_the_learners():
    store = MemoryStore()
    sid = make_scenario(store)
    bad = grade_json({"prio.tradeoffs": "a quote the learner never wrote"})
    llm = FakeLLM([text(bad), text(grade_json())])
    out = Tools(store, llm, "me", "s1").call("grade_answer", {"scenario_id": sid, "learner_answer": ANSWER})
    assert "grade_id" in out and len(llm.calls) == 2
    assert "rejected" in llm.calls[1]["messages"][0]["content"]


def test_grader_gives_up_after_second_bad_attempt():
    store = MemoryStore()
    sid = make_scenario(store)
    bad = grade_json({"prio.tradeoffs": "invented"})
    out = Tools(store, FakeLLM([text(bad), text(bad)]), "me", "s1").call(
        "grade_answer", {"scenario_id": sid, "learner_answer": ANSWER})
    assert "error" in out and "validation" in out["error"] and not store.grades


def test_quote_match_ignores_case_and_whitespace():
    store = MemoryStore()
    sid = make_scenario(store)
    loose = grade_json({"prio.tradeoffs": "TWELVE   tickets beat one\nloud customer"})
    out = Tools(store, FakeLLM([text(loose)]), "me", "s1").call(
        "grade_answer", {"scenario_id": sid, "learner_answer": ANSWER})
    assert "grade_id" in out


def test_quote_may_join_exact_pieces_of_the_answer_with_an_ellipsis():
    from pm_tutor.tools import _is_excerpt, _norm
    hay = _norm("The test ran during the November sale, so shoppers had high intent. Three days is also too short to cover a week.")
    ok = lambda q: _is_excerpt(q, hay)
    assert ok("The test ran during the November sale... Three days is also too short")   # two exact pieces, in order
    assert ok("shoppers had high intent \u2026 Three days is also too short")             # unicode ellipsis
    assert ok("Three days is also too short")                                            # plain exact excerpt, as before
    assert not ok("Three days is also too short... The test ran during the November sale")  # pieces out of order
    assert not ok("The test ran during the November sale and Three days is also too short")  # joined with 'and'
    assert not ok("The test ran during the November sale... something the learner never wrote")
    assert not ok("sale... days")                                                         # pieces too short to mean anything
    assert not ok("a b... c d... e f... g h")                                             # too many pieces
    assert not ok("...") and not ok("")


def test_grader_accepts_a_stitched_quote_without_a_regrade():
    store = MemoryStore()
    sid = make_scenario(store)
    stitched = grade_json({"prio.tradeoffs": "twelve tickets beat one... even though it is large"})
    llm = FakeLLM([text(stitched)])
    out = Tools(store, llm, "me", "s1").call("grade_answer", {"scenario_id": sid, "learner_answer": ANSWER})
    assert "grade_id" in out and len(llm.calls) == 1


def test_unverified_scenario_cannot_be_graded_or_simulated():
    store = MemoryStore()
    tools = Tools(store, FakeLLM([]), "me", "s1")
    p = make_scenario(store, "prioritization", verified=False)
    i = make_scenario(store, "interview", verified=False)
    assert "not verified" in tools.call("grade_answer", {"scenario_id": p, "learner_answer": "x"})["error"]
    assert "not verified" in tools.call("persona_reply", {"scenario_id": i, "question": "hi"})["error"]


def test_interview_flow_and_question_limit():
    store = MemoryStore()
    sid = make_scenario(store, "interview")
    llm = FakeLLM([text("I use a spreadsheet.")] * 10)
    tools = Tools(store, llm, "me", "s1")
    first = tools.call("persona_reply", {"scenario_id": sid, "question": "How do you track renewals today?"})
    assert first == {"answer": "I use a spreadsheet.", "questions_left": 9}
    for _ in range(9):
        tools.call("persona_reply", {"scenario_id": sid, "question": "And then?"})
    assert "interview is over" in tools.call("persona_reply", {"scenario_id": sid, "question": "More?"})["error"]
    # the persona's system prompt carries the private facts; the learner-visible output does not
    assert "underlying_problem" in llm.calls[0]["system"]

    # interview quotes may come from the learner's own questions
    skills = list(RUBRICS["interview"])
    grading = json.dumps({"scores": [
        {"skill": skills[0], "score": 4, "quote": "How do you track renewals today?", "reason": "r"},
        {"skill": skills[1], "score": 5, "quote": "How do you track renewals today?", "reason": "r"},
        {"skill": skills[2], "score": 3, "quote": "And then?", "reason": "r"},
        {"skill": skills[3], "score": 2, "quote": "wants a dashboard", "reason": "r"}], "feedback": "f"})
    out = Tools(store, FakeLLM([text(grading)]), "me", "s1").call(
        "grade_answer", {"scenario_id": sid, "learner_answer": "The customer wants a dashboard."})
    assert "grade_id" in out


def test_grade_can_only_be_applied_once_and_bad_args_are_errors():
    store = MemoryStore()
    sid = make_scenario(store)
    tools = Tools(store, FakeLLM([text(grade_json())]), "me", "s1")
    gid = tools.call("grade_answer", {"scenario_id": sid, "learner_answer": ANSWER})["grade_id"]
    assert "mastery" in tools.call("update_learner_state", {"grade_id": gid})
    assert "already applied" in tools.call("update_learner_state", {"grade_id": gid})["error"]
    assert "bad arguments" in tools.call("grade_answer", {})["error"]
    assert "unknown tool" in tools.call("nope", {})["error"]


def test_pick_next_activity_prefers_due_weakest_skill():
    store = MemoryStore()
    learner = store.get_learner("me")
    for k, v in learner["skills"].items():
        v["mastery"] = 0.8
    learner["skills"]["disc.follow_up"]["mastery"] = 0.2
    store.save_learner("me", learner)
    out = Tools(store, FakeLLM([]), "me", "s1").call("pick_next_activity", {})
    assert out["focus_skill"] == "disc.follow_up" and out["type"] == "interview"
    assert out["difficulty"] == "easy"


# ---- interview preparation ---------------------------------------------

from datetime import timedelta  # noqa: E402

MOCK_PUBLIC = {"title": "Senior PM, B2B SaaS", "role": "Senior PM", "level": "senior", "kind": "behavioral",
               "company_context": "50-person SaaS company", "opening_question": "Tell me about a feature you cut."}
MOCK_PRIVATE = {"what_good_looks_like": ["names the trade-off", "gives a number"],
                "followups": ["What did the customer say?"], "red_flags": ["we did everything"]}
MOCK_ANSWERS = ["I cut the reporting module because only three of forty accounts used it.",
                "The sales lead pushed back, so I showed usage data and offered a lighter export.",
                "Churn stayed flat and we freed two engineers for a quarter.",
                "Looking back I would have asked support before sales.",
                "I would run the same review every quarter."]


def mock_scenario(store, verified=True):
    return store.create_scenario({
        "type": "mock_interview", "skills": list(RUBRICS["mock_interview"]), "public": MOCK_PUBLIC,
        "private": MOCK_PRIVATE, "verified": verified, "verifier_notes": "", "learner_id": "me",
        "created_at": now(), "transcript": [], "pending_question": MOCK_PUBLIC["opening_question"]})


def test_set_goal_validates_and_reports_days():
    store = MemoryStore()
    tools = Tools(store, FakeLLM([]), "me", "s1")
    assert "role is required" in tools.call("set_goal", {})["error"]
    assert "must look like" in tools.call("set_goal", {"role": "PM", "interview_date": "next week"})["error"]
    assert "in the past" in tools.call("set_goal", {"role": "PM", "interview_date": "2020-01-01"})["error"]
    d = (now() + timedelta(days=10)).date().isoformat()
    out = tools.call("set_goal", {"role": "Senior PM", "interview_date": d})
    assert out["days_to_interview"] == 10
    assert store.get_learner("me")["goal"]["role"] == "Senior PM"
    assert tools.call("get_learner_state", {})["days_to_interview"] == 10
    assert tools.call("set_goal", {"clear": True}) == {"goal": None}


def test_pick_next_activity_respects_goal():
    store = MemoryStore()
    tools = Tools(store, FakeLLM([]), "me", "s1")

    def lower_int_skills():
        learner = store.get_learner("me")
        for k, v in learner["skills"].items():
            v["mastery"] = 0.2 if k.startswith("int.") else 0.8
        store.save_learner("me", learner)

    lower_int_skills()
    # no goal: interview skills are never offered, even when they are the weakest
    assert not tools.call("pick_next_activity", {})["focus_skill"].startswith("int.")
    # goal with a far date: interview skills compete with the rest, so the weakest wins
    far = (now() + timedelta(days=60)).date().isoformat()
    tools.call("set_goal", {"role": "PM", "interview_date": far})
    assert tools.call("pick_next_activity", {})["type"] == "mock_interview"
    # close to the date: only interview skills, whatever their mastery
    learner = store.get_learner("me")
    for v in learner["skills"].values():
        v["mastery"] = 0.8
    learner["skills"]["prio.tradeoffs"]["mastery"] = 0.0
    store.save_learner("me", learner)
    near = (now() + timedelta(days=5)).date().isoformat()
    tools.call("set_goal", {"role": "PM", "interview_date": near})
    assert tools.call("pick_next_activity", {})["type"] == "mock_interview"
    # an explicit request overrides the schedule
    assert tools.call("pick_next_activity", {"focus_type": "prioritization"})["type"] == "prioritization"
    assert "focus_type" in tools.call("pick_next_activity", {"focus_type": "x"})["error"]


def test_old_learner_gets_new_skills_and_goal():
    store = MemoryStore()
    store.learners["old"] = {"skills": {"prio.tradeoffs": {"mastery": 0.9, "evidence_count": 4,
                                                          "last_practiced": None, "next_review": now()}},
                             "misconceptions": [], "summary": "", "created_at": now()}
    learner = store.get_learner("old")
    assert learner["goal"] is None and "int.specifics" in learner["skills"]
    assert learner["skills"]["prio.tradeoffs"]["mastery"] == 0.9


def test_create_mock_scenario_validates_input():
    tools = Tools(MemoryStore(), FakeLLM([]), "me", "s1")
    skills = list(RUBRICS["mock_interview"])
    bad_kind = dict(MOCK_PUBLIC, kind="trivia")
    no_q = dict(MOCK_PUBLIC, opening_question=" ")
    assert "kind" in tools.call("create_scenario", {"type": "mock_interview", "skills": skills,
                                                    "public": bad_kind, "private": MOCK_PRIVATE})["error"]
    assert "opening_question" in tools.call("create_scenario", {"type": "mock_interview", "skills": skills,
                                                                "public": no_q, "private": MOCK_PRIVATE})["error"]
    assert "subset" in tools.call("create_scenario", {"type": "mock_interview", "skills": ["prio.tradeoffs"],
                                                      "public": MOCK_PUBLIC, "private": MOCK_PRIVATE})["error"]
    ok = tools.call("create_scenario", {"type": "mock_interview", "skills": skills,
                                        "public": MOCK_PUBLIC, "private": MOCK_PRIVATE})
    assert ok["status"] == "unverified"


def test_mock_interview_flow_grade_and_mastery():
    store = MemoryStore()
    sid = mock_scenario(store)
    follow = [text(f"Follow-up {i}?") for i in range(4)]
    llm = FakeLLM(follow)
    tools = Tools(store, llm, "me", "s1")
    outs = [tools.call("interviewer_reply", {"scenario_id": sid, "answer": a}) for a in MOCK_ANSWERS[:4]]
    assert outs[0] == {"done": False, "interviewer": "Follow-up 0?", "answers_left": 4}
    last = tools.call("interviewer_reply", {"scenario_id": sid, "answer": MOCK_ANSWERS[4]})
    assert last["done"] is True and last["answers_left"] == 0
    assert len(llm.calls) == 4  # the closing line costs no model call
    assert "over" in tools.call("interviewer_reply", {"scenario_id": sid, "answer": "more"})["error"]
    t = store.get_scenario(sid)["transcript"]
    assert t[0]["q"] == MOCK_PUBLIC["opening_question"] and t[1]["q"] == "Follow-up 0?"
    # private notes reach the interviewer model but never the tool result
    assert "what_good_looks_like" in llm.calls[0]["system"] and "what_good_looks_like" not in json.dumps(outs)

    skills = list(RUBRICS["mock_interview"])
    quotes = ["only three of forty accounts used it", "I showed usage data", "freed two engineers",
              "I would have asked support before sales"]
    grading = json.dumps({"scores": [{"skill": s, "score": sc, "quote": q, "reason": "r"}
                                     for s, sc, q in zip(skills, [4, 5, 3, 2], quotes)], "feedback": "f"})
    out = Tools(store, FakeLLM([text(grading)]), "me", "s1").call("grade_answer", {"scenario_id": sid})
    assert "grade_id" in out
    applied = tools.call("update_learner_state", {"grade_id": out["grade_id"]})
    assert applied["mastery"]["int.specifics"] == pytest.approx(0.65)
    # score 2 -> x = 0.25; first evidence: 0.3 + 0.5 * (0.25 - 0.3) = 0.275
    assert store.get_learner("me")["skills"]["int.holding_under_pushback"]["mastery"] == pytest.approx(0.275)


def test_mock_grading_rejects_interviewer_words_and_needs_answers():
    store = MemoryStore()
    sid = mock_scenario(store)
    tools = Tools(store, FakeLLM([]), "me", "s1")
    assert "no interview answers" in tools.call("grade_answer", {"scenario_id": sid})["error"]
    store.update_scenario(sid, transcript=[{"q": "Tell me about a feature you cut.", "a": MOCK_ANSWERS[0]}])
    skills = list(RUBRICS["mock_interview"])
    bad = json.dumps({"scores": [{"skill": s, "score": 3, "quote": "Tell me about a feature you cut.",
                                  "reason": "r"} for s in skills], "feedback": "f"})
    out = Tools(store, FakeLLM([text(bad), text(bad)]), "me", "s1").call("grade_answer", {"scenario_id": sid})
    assert "validation" in out["error"]


def test_mock_scenarios_need_verification_and_empty_answers_are_errors():
    store = MemoryStore()
    tools = Tools(store, FakeLLM([]), "me", "s1")
    sid = mock_scenario(store, verified=False)
    assert "not verified" in tools.call("interviewer_reply", {"scenario_id": sid, "answer": "x"})["error"]
    ok = mock_scenario(store)
    assert "empty" in tools.call("interviewer_reply", {"scenario_id": ok, "answer": "  "})["error"]
    p = make_scenario(store)
    assert "mock interview" in tools.call("interviewer_reply", {"scenario_id": p, "answer": "x"})["error"]


# ---- saved chat size ---------------------------------------------------------
def test_fit_drops_whole_old_turns_and_never_orphans_a_tool_result():
    from pm_tutor.loop import fit
    big = "x" * 4000
    turn = lambda n: [
        {"role": "user", "content": f"learner {n}"},
        {"role": "assistant", "content": [{"type": "tool_use", "id": f"t{n}", "name": "get_learner_state", "input": {}}]},
        {"role": "user", "content": [{"type": "tool_result", "tool_use_id": f"t{n}", "content": big, "is_error": False}]},
        {"role": "assistant", "content": [{"type": "text", "text": f"reply {n}"}]}]
    msgs = sum((turn(n) for n in range(10)), [])
    out = fit(msgs, limit=9000)
    assert out[0]["role"] == "user" and isinstance(out[0]["content"], str)   # starts at a learner message
    assert out[-1] == msgs[-1]                                                 # newest turn kept
    assert len(out) < len(msgs) and len(out) % 4 == 0                          # only whole turns removed
    assert fit(msgs[:4], limit=10) == msgs[:4]                                 # the last turn is never dropped


def test_tutor_restore_keeps_session_and_history():
    store = MemoryStore()
    t1 = Tutor(FakeLLM([text("one")]), store, "me")
    t1.turn("hello")
    t2 = Tutor.restore(FakeLLM([text("two")]), store, "me")
    assert t2.session_id == t1.session_id and t2.turns == 1
    assert [m["content"] for m in t2.messages if isinstance(m["content"], str)] == ["hello"]
    assert Tutor.restore(FakeLLM([]), MemoryStore(), "me").turns == 0          # nothing saved: a new chat


def test_compact_trims_old_tool_results_but_keeps_ids():
    import json
    from pm_tutor.loop import compact
    big = json.dumps({"scenario_id": "s1", "public": "x" * 500, "ok": True})
    ms = [{"role": "user", "content": "start"},
          {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "a", "content": big}]},
          {"role": "user", "content": "my answer"},
          {"role": "user", "content": [{"type": "tool_result", "tool_use_id": "b", "content": big}]}]
    out = compact(ms)
    old = json.loads(out[1]["content"][0]["content"])
    assert old["scenario_id"] == "s1" and "public" not in old and old["_trimmed"] == ["public"]
    assert out[3]["content"][0]["content"] == big  # current turn untouched


def test_usage_log_counts_by_caller():
    from pm_tutor.llm import UsageLog

    class L:
        def create(self, **kw):
            return {"content": [], "usage": {"input": 10, "output": 3}}

    u = UsageLog(L())

    def grade():
        return u.create(system="", messages=[])
    grade(); grade()
    assert u.totals["grade"] == {"calls": 2, "input": 20, "output": 6}
