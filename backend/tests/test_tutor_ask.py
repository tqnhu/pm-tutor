"""Ask the tutor: the model picks the step, code checks it."""
import json

import pytest
from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.store import MemoryStore
from pm_tutor.tutor import FALLBACK, MINUTES
from tests.fake_llm import FakeLLM, text


def client(*replies):
    llm = FakeLLM([text(r if isinstance(r, str) else json.dumps(r)) for r in replies])
    store = MemoryStore()
    return TestClient(create_app(store, lambda: llm)), llm, store


def ask(c, *messages):
    msgs = [{"role": "user" if i % 2 == 0 else "tutor", "text": t} for i, t in enumerate(messages)]
    return c.post("/api/learners/a/tutor", json={"messages": msgs})


def suggest(*kinds, minutes=None):
    return {"action": "suggest", "text": "Here.", "minutes": minutes, "items": [{"kind": k, "why": "why"} for k in kinds]}


def test_one_call_suggests_and_sends_the_earlier_turns():
    c, llm, store = client(suggest("strategy"))
    r = ask(c, "something on strategy", "How long?", "20 minutes")
    assert r.status_code == 200
    assert r.json() == {"action": "suggest", "text": "Here.", "items": [{"kind": "strategy", "why": "why"}], "skills": []}
    assert len(llm.calls) == 1
    sent = llm.calls[0]["messages"][0]["content"]
    assert "something on strategy" in sent and "How long?" in sent
    assert store.get_learner("a")["usage"]["chat"]["n"] == 1


@pytest.mark.parametrize("kinds,minutes,expect", [
    (("pushback", "metrics", "strategy"), 25, ["pushback", "metrics"]),   # 10 + 15 fits; 20 more does not
    (("pushback", "metrics"), 20, ["pushback"]),                          # never over the time given
    (("prd", "metrics"), 10, ["prd"]),                                    # the first is always kept
    (("strategy", "strategy", "nonsense", "mock", "metrics", "prd"), None, ["strategy", "mock", "metrics"]),
])
def test_code_checks_the_suggestion(kinds, minutes, expect):
    c, _, _ = client(suggest(*kinds, minutes=minutes))
    assert [i["kind"] for i in ask(c, "plan").json()["items"]] == expect


@pytest.mark.parametrize("reply", [
    {"action": "grade", "text": "5 of 5"}, {"action": "suggest", "text": "x", "items": [{"kind": "nonsense"}]},
    {"action": "ask", "text": ""},
])
def test_an_unusable_reply_falls_back_to_one_exercise(reply):
    c, _, _ = client(reply)
    out = ask(c, "hm").json()
    assert out["action"] == "suggest" and out["text"] == FALLBACK
    assert len(out["items"]) == 1 and out["items"][0]["kind"] in MINUTES


def test_text_that_is_not_json_falls_back():
    c, _, _ = client("no", "still no")
    assert ask(c, "hm").json()["text"] == FALLBACK


def test_skills_are_filled_from_the_learners_own_scores():
    c, _, store = client({"action": "skills", "text": "Lowest now.", "items": [{"kind": "prd"}]})
    learner = store.get_learner("a")
    learner["skills"]["str.assumptions"].update(mastery=0.12, evidence_count=2)
    learner["skills"]["met.guardrail"].update(mastery=0.5, evidence_count=1)
    store.save_learner("a", learner)
    out = ask(c, "where am I weak?").json()
    assert [(s["kind"], s["mastery"]) for s in out["skills"]] == [("strategy", 12), ("metrics", 50)]
    assert out["items"] == []


def test_the_prompt_has_no_case_content_and_hides_interview_skills_without_a_goal():
    c, llm, store = client(suggest("metrics"))
    store.create_scenario({"type": "strategy", "skills": [], "public": {"title": "PUBLIC-X"}, "private": {"k": "SECRET-X"},
                           "verified": True, "learner_id": "a", "transcript": []})
    ask(c, "hello")
    system = llm.calls[0]["system"]
    assert "SECRET-X" not in system and "PUBLIC-X" not in system
    assert "Holding under" not in system and '"exercise": "mock"' not in system


def test_bad_input_and_the_daily_limit(monkeypatch):
    monkeypatch.setenv("CHAT_DAILY_CAP", "1")
    c, llm, _ = client(suggest("metrics"))
    assert c.post("/api/learners/a/tutor", json={"messages": []}).status_code == 422
    assert ask(c, "x" * 501).status_code == 422
    assert ask(c, "hi").status_code == 200
    r = ask(c, "again")
    assert r.status_code == 429 and "chat messages" in r.json()["detail"]
    assert len(llm.calls) == 1
