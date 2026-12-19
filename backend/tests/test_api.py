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
