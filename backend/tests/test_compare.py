"""Model answers: written once after grading, kept with the case and the attempt, and tied to the answer key."""
import json

from pm_tutor.skills import RUBRICS
from tests.fake_llm import NUMBERS_OK, FakeLLM, text
from tests.test_retake import MY, env, first_case, grade, history, mastery, retake  # noqa: F401  (env is a fixture)

STRONG = "I would ship a lighter plan and leave the free tier alone, then watch churn for one quarter."
DIFF = {"skill": "str.tradeoffs", "point": "It says what it will not do.", "quote": "leave the free tier alone"}


def reply(differences=(), model_answer=None):
    body = {"differences": list(differences)}
    if model_answer is not None:
        body["model_answer"] = model_answer
    return text(json.dumps(body))


def diff(**changes):
    return {**DIFF, "skill": list(RUBRICS["strategy"])[0], **changes}


def ask(c, gid, lid="a"):
    return c.post(f"/api/learners/{lid}/grades/{gid}/model-answer")


def test_written_once_then_read_back_without_a_model_call(env):  # noqa: F811
    c, llm, store = env
    _, result = first_case(c, llm)
    gid = result["grade_id"]
    assert history(c)[0]["id"] == gid and history(c)[0]["compared"] is False
    before = mastery(store)
    llm.script = [reply([diff()], STRONG)]
    out = ask(c, gid).json()
    assert out["model_answer"] == STRONG and out["your_answer"] == MY
    assert out["differences"][0]["quote"] == DIFF["quote"] and out["differences"][0]["name"]
    llm.script = []  # any model call would raise
    assert ask(c, gid).json() == out
    assert history(c)[0]["compared"] is True and mastery(store) == before


def test_a_retake_keeps_the_model_answer_and_gets_its_own_differences(env):  # noqa: F811
    c, llm, _ = env
    _, result = first_case(c, llm)
    llm.script = [reply([diff()], STRONG)]
    ask(c, result["grade_id"])
    copy, done = retake(c, llm, result["grade_id"], 4)
    assert "model_answer" not in json.dumps(copy)
    llm.script = [reply([], model_answer="a different answer")]
    out = ask(c, done["grade_id"]).json()
    assert out["model_answer"] == STRONG and out["differences"] == []


def test_a_quote_that_is_not_in_the_model_answer_is_retried_then_refused(env):  # noqa: F811
    c, llm, store = env
    _, result = first_case(c, llm)
    bad = reply([diff(quote="words that are not there")], STRONG)
    llm.script = [bad, reply([diff()], STRONG)]
    assert ask(c, result["grade_id"]).status_code == 200
    _, other = first_case(c, llm)
    llm.script = [bad, bad]
    r = ask(c, other["grade_id"])
    assert r.status_code == 502 and "Try again" in r.json()["detail"]
    assert "comparison" not in store.get_grade("a", other["grade_id"])


def test_the_prioritization_order_is_written_by_code_from_the_key(env):  # noqa: F811
    c, llm, _ = env
    llm.script = [text(json.dumps({"scores": [{"skill": s, "score": 3, "quote": "CSV export first", "reason": "ok"}
                                             for s in RUBRICS["prioritization"]], "feedback": "Fine."}))]
    result = c.post("/api/learners/a/practice/sample", json={"answer": "CSV export first, it is cheap."}).json()
    llm.script = [reply([], "The mobile app has no evidence, so it waits.")]
    out = ask(c, result["grade_id"]).json()
    assert out["model_answer"].startswith("My top three, in order:\n1. CSV export\n2. Single sign-on\n3. Mobile app\n\n")


def test_only_the_owner_and_only_written_cases(env):  # noqa: F811
    c, llm, store = env
    _, result = first_case(c, llm)
    llm.script = []
    assert ask(c, result["grade_id"], lid="someone-else").status_code == 404
    assert ask(c, "nope").status_code == 404
    store.update_scenario(store.get_grade("a", result["grade_id"])["scenario_id"], type="pushback")
    assert ask(c, result["grade_id"]).status_code == 422


def test_daily_cap(env, monkeypatch):  # noqa: F811
    c, llm, _ = env
    monkeypatch.setenv("COMPARE_DAILY_CAP", "1")
    _, one = first_case(c, llm)
    _, two = first_case(c, llm)
    llm.script = [reply([], STRONG)]
    assert ask(c, one["grade_id"]).status_code == 200
    llm.script = []
    r = ask(c, two["grade_id"])
    assert r.status_code == 429 and "model answers" in r.json()["detail"]
    assert ask(c, one["grade_id"]).status_code == 200  # a saved one still opens
