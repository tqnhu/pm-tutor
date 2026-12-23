"""The case pool through the practice flow: a hit makes no model call, a miss writes and shares a case."""
import json

from fastapi.testclient import TestClient

from pm_tutor.api import create_app
from pm_tutor.pool import fill
from pm_tutor.store import MemoryStore
from tests.fake_llm import FakeLLM
from tests.test_api import CASE, case_script, grade


def setup(script, store=None):
    store = store or MemoryStore()
    llm = FakeLLM(script)
    return TestClient(create_app(store, lambda: llm)), store, llm


def test_second_learner_gets_the_pooled_case_with_no_model_call():
    c, store, llm = setup(case_script())
    first = c.post("/api/learners/a/practice/case").json()
    assert store.pool_count("prioritization", first["difficulty"]) == 1  # shared once verified
    calls = len(llm.calls)
    second = c.post("/api/learners/b/practice/case")
    assert second.status_code == 200
    body = second.json()
    assert len(llm.calls) == calls  # served from the pool: no model calls
    assert body["public"] == first["public"] and body["scenario_id"] != first["scenario_id"]
    assert "answer_key" not in json.dumps(body)
    sc = store.get_scenario(body["scenario_id"])
    assert sc["verified"] is True and sc["learner_id"] == "b" and sc["transcript"] == [] and sc["pool_id"]


def test_the_same_learner_is_not_served_their_own_case_again():
    c, _, llm = setup(case_script() + case_script())
    c.post("/api/learners/a/practice/case")
    before = len(llm.calls)
    c.post("/api/learners/a/practice/case")
    assert len(llm.calls) > before  # a had it already, so a new case was written


def test_a_pooled_case_can_be_submitted_graded_and_applied():
    c, store, llm = setup(case_script())
    c.post("/api/learners/a/practice/case")
    case = c.post("/api/learners/b/practice/case").json()
    ans = "I would ship a, c and e because retention beats the loud request."
    llm.script = [grade(["prio.tradeoffs", "prio.evidence_weighting", "prio.effort_estimation", "prio.saying_no"], "retention beats the loud request")]
    r = c.post(f"/api/learners/b/practice/{case['scenario_id']}/submit", json={"answer": ans})
    assert r.status_code == 200, r.text
    assert r.json()["answer_key"]["top3"] == CASE["answer_key"]["top3"]
    # the pooled original is untouched and a's own copy is still ungraded
    assert store.get_learner("a")["skills"]["prio.tradeoffs"]["evidence_count"] == 0


def test_a_failed_pool_read_falls_back_to_writing_a_case():
    c, store, llm = setup(case_script())
    def boom(*a, **k):
        raise RuntimeError("redis down")
    store.pool_take = boom
    assert c.post("/api/learners/a/practice/case").status_code == 200


def test_unverified_cases_are_never_pooled():
    c, store, _ = setup(case_script(False) + case_script(False))
    assert c.post("/api/learners/a/practice/case").status_code == 502
    assert all(store.pool_count("prioritization", d) == 0 for d in ("easy", "medium", "hard"))


def test_other_kinds_are_not_pooled():
    strategy = {"title": "A free tier", "context": "Churn is 2.1%.", "question": "Respond?",
                "strong_points": ["commits"], "pitfalls": ["lists options"]}
    ok = {"stop_reason": "end_turn", "content": [{"type": "text", "text": json.dumps({"verified": True, "notes": "ok"})}]}
    text = lambda t: {"stop_reason": "end_turn", "content": [{"type": "text", "text": t}]}
    c, store, _ = setup([text(json.dumps(strategy)), text(json.dumps({"checks": [], "consistent": True, "mismatch": ""})), ok])
    assert c.post("/api/learners/a/practice/case?kind=strategy").status_code == 200
    assert store.pool == {}


def test_fill_tops_up_each_difficulty_with_distinct_verified_cases():
    n = iter(range(100))
    def script():
        i = next(n)
        case = {**CASE, "title": f"Case {i}"}
        text = lambda t: {"stop_reason": "end_turn", "content": [{"type": "text", "text": t}]}
        return [text(json.dumps(case)), text(json.dumps({"top3": ["a", "c", "e"], "reasoning": "x", "problems": []})),
                text(json.dumps({"verified": True, "notes": "fine"}))]
    steps = [s for _ in range(6) for s in script()]
    store, llm = MemoryStore(), FakeLLM(steps)
    added = fill(store, llm, target=2, say=lambda *_: None)
    assert added == {"easy": 2, "medium": 2, "hard": 2}
    assert all(store.pool_count("prioritization", d) == 2 for d in ("easy", "medium", "hard"))
    assert fill(store, FakeLLM([]), target=2, say=lambda *_: None) == {"easy": 0, "medium": 0, "hard": 0}  # nothing to do
