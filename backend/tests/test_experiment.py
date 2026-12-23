"""Experiment cases: the drawn numbers always support the stated decision, and code has the last word on it."""
import json
import random

import pytest

from pm_tutor import experiment as e
from pm_tutor.skills import RUBRICS
from tests.fake_llm import text
from tests.test_new_cases import BAD, OK, setup

WORDS = {"title": "A shorter form", "context": "Half of visitors saw the old form and half the new one.", "people": "visitors",
         "main_metric": "Finished sign-up", "must_not_fall": "Set up a project", "must_not_rise": "Contacted support"}
ALL = sorted({(d, p) for by in e.PATTERNS.values() for d, ps in by.items() for p in ps})


@pytest.mark.parametrize("decision,pattern", ALL)
def test_every_pattern_gives_its_decision_at_any_usual_confidence(decision, pattern):
    r = random.Random(7)
    for _ in range(200):
        data = e.make_data("easy", r, pattern)
        assert {e.decide(data, c)[0] for c in (0.90, 0.95, 0.99)} == {decision}
        public, key = e.assemble(data, WORDS)
        assert key["decision"] == decision and e.problem(public, key) == ""
        assert not {"pattern", "decision", "why"} & set(public)
        assert "nan" not in key["why"] and ".0 visitors" not in key["why"]
        for m in public["metrics"] + public.get("split", []):
            assert round(m["new"] - m["old"], 1) == pytest.approx(m["diff"]) and m["low"] <= m["diff"] <= m["high"]
        if "split" in public:
            assert [sum(s["counts"][i] for s in public["split"]) for i in (0, 1)] == public["metrics"][0]["counts"]
        assert any(n["decides"] for n in key["notes"]) or key["decision"] == "unsure"


@pytest.mark.parametrize("difficulty", list(e.PATTERNS))
def test_the_three_decisions_come_up_about_equally(difficulty):
    r = random.Random(1)
    got = [e.decide(e.make_data(difficulty, r))[0] for _ in range(900)]
    assert all(230 < got.count(d) < 370 for d in e.DECISIONS)


def test_the_range_matches_a_worked_example():
    # 31.0% of 12,040 against 34.2% of 11,985: +3.2 points, about +2.0 to +4.4
    d, lo, hi = e.difference([3732, 4099], [12040, 11985])
    assert (round(d, 1), round(lo, 1), round(hi, 1)) == (3.2, 2.0, 4.4)
    assert e.uneven([20000, 18900]) and not e.uneven([20000, 19900])


def test_words_with_figures_or_missing_names_are_refused():
    data = e.make_data("easy", random.Random(1))
    for bad in ({"context": "Sign-ups rose 3 points."}, {"main_metric": ""}, {"must_not_rise": "finished sign-up"}):
        with pytest.raises(ValueError):
            e.assemble(data, {**WORDS, **bad})


def test_a_stored_case_whose_key_or_figures_were_changed_is_caught():
    public, key = e.assemble(e.make_data("easy", random.Random(2), "clear_win"), WORDS)
    assert "answer key" in e.problem(public, {**key, "decision": "stop"})
    public["metrics"][0]["new"] += 1
    assert "do not match" in e.problem(public, key)
    assert "incomplete" in e.problem({"title": "x"}, key)


def test_the_decision_is_read_from_the_first_line_only():
    assert e.decision_in("Decision: Do not ship\n\nWhy:\nx") == "stop"
    assert e.decision_in("decision: cannot tell yet.") == "unsure"
    assert e.decision_in("I would ship it") is None and e.decision_in("Decision:\nShip it") is None


def scores(quote, n=5):
    return text(json.dumps({"scores": [{"skill": s, "score": n, "quote": quote, "reason": "ok"} for s in RUBRICS["experiment"]], "feedback": "Fine."}))


def start(monkeypatch, pattern):
    made = e.make_data
    monkeypatch.setattr(e, "make_data", lambda d: made(d, random.Random(4), pattern))
    c, llm = setup([text(json.dumps(WORDS)), OK])
    r = c.post("/api/learners/a/practice/case?kind=experiment")
    assert r.status_code == 200, r.text
    return c, llm, r.json()


def test_a_wrong_decision_cannot_score_above_two_whatever_the_model_says(monkeypatch):
    c, llm, case = start(monkeypatch, "guard_broken")
    assert case["type"] == "experiment" and case["focus_skill"].startswith("exp.")
    assert not {"decision", "pattern", "why", "notes"} & set(case["public"])
    asked = json.dumps(llm.calls[0], default=str)
    assert "guard_broken" not in asked  # the writer never learns the result
    assert any(x in asked for x in e.SETTINGS)  # code picks the setting, so cases do not repeat one
    url = f"/api/learners/a/practice/{case['scenario_id']}/submit"
    assert c.post(url, json={"answer": "Why:\nSign-ups went up."}).status_code == 422  # no decision, no grading
    llm.script = [scores("Sign-ups went up")]
    out = c.post(url, json={"answer": "Decision: Ship it\n\nWhy:\nSign-ups went up."}).json()
    got = {s["skill"]: s for s in out["scores"]}
    assert got["exp.decision"]["score"] == 2 and "Do not ship" in got["exp.decision"]["reason"]
    assert got["exp.certainty"]["score"] == 5 and got["exp.headline"]["score"] == 5
    assert out["answer_key"]["decision"] == "stop" and len(out["answer_key"]["notes"]) == 3


def test_a_right_decision_keeps_the_models_score(monkeypatch):
    c, llm, case = start(monkeypatch, "guard_broken")
    llm.script = [scores("Set-ups fell")]
    out = c.post(f"/api/learners/a/practice/{case['scenario_id']}/submit", json={"answer": "Decision: Do not ship\n\nWhy:\nSet-ups fell."}).json()
    assert {s["score"] for s in out["scores"]} == {5}


def test_a_story_that_fails_review_is_never_shown():
    c, _ = setup([text(json.dumps(WORDS)), BAD, text(json.dumps(WORDS)), BAD])
    assert c.post("/api/learners/a/practice/case?kind=experiment").status_code == 502
