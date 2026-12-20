import json
from datetime import timedelta

import pytest

from pm_tutor.store import MemoryStore, RedisStore, UpstashClient, now


class FakeRedis:
    """The few Redis commands RedisStore uses, over a dict. Values go through JSON text like the real thing."""

    def __init__(self):
        self.kv, self.lists, self.ttl = {}, {}, {}

    def __call__(self, cmd):
        op, key, *rest = cmd
        if op == "GET":
            return self.kv.get(key)
        if op == "SET":
            self.kv[key] = rest[0]
            return "OK"
        if op == "RPUSH":
            self.lists.setdefault(key, []).append(rest[0])
            return len(self.lists[key])
        if op == "EXPIRE":
            self.ttl[key] = int(rest[0])
            return 1
        if op == "DEL":
            return 1 if self.kv.pop(key, None) is not None else 0
        if op == "KEYS":
            import fnmatch
            return [k for k in self.kv if fnmatch.fnmatch(k, key)]
        raise AssertionError(f"unexpected command {cmd}")


@pytest.fixture(params=["memory", "redis"])
def store(request):
    return MemoryStore() if request.param == "memory" else RedisStore(FakeRedis())


def test_learner_roundtrip_keeps_datetimes(store):
    l = store.get_learner("a")
    l["skills"]["prio.tradeoffs"].update(mastery=0.6, evidence_count=2, last_practiced=now(), next_review=now() + timedelta(days=3))
    store.save_learner("a", l)
    back = store.get_learner("a")["skills"]["prio.tradeoffs"]
    assert back["mastery"] == 0.6 and back["evidence_count"] == 2
    assert back["next_review"] > now() and back["next_review"].tzinfo is not None
    assert store.get_learner("b")["skills"]["prio.tradeoffs"]["mastery"] == 0.3  # learners are separate


def test_scenario_create_get_update(store):
    sid = store.create_scenario({"type": "prioritization", "verified": False, "transcript": []})
    assert store.get_scenario("nope") is None
    store.update_scenario(sid, verified=True, graded=True)
    sc = store.get_scenario(sid)
    assert sc["verified"] is True and sc["graded"] is True and sc["type"] == "prioritization"


def test_grade_create_get_update(store):
    gid = store.create_grade("a", {"scores": [], "applied": False})
    store.update_grade("a", gid, applied=True)
    assert store.get_grade("a", gid)["applied"] is True
    assert store.get_grade("b", gid) is None


def test_sessions_and_events_do_not_raise(store):
    sid = store.start_session("a")
    store.add_event("a", sid, "learner", "hi")
    store.end_session("a", sid, 1)


def test_redis_store_keeps_documents_as_json_and_expires_events():
    fake = FakeRedis()
    s = RedisStore(fake)
    sid = s.start_session("a")
    s.add_event("a", sid, "tool_call", "x" * 30000)
    assert all(isinstance(v, str) for v in fake.kv.values())
    assert len(json.loads(fake.lists[f"events:a:{sid}"][0])["content"]) == 20000
    assert fake.ttl[f"events:a:{sid}"] == RedisStore.EVENT_TTL


def test_upstash_client_needs_credentials(monkeypatch):
    for k in ("UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN", "KV_REST_API_URL", "KV_REST_API_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    with pytest.raises(RuntimeError):
        UpstashClient()
    monkeypatch.setenv("KV_REST_API_URL", "https://x.upstash.io/")
    monkeypatch.setenv("KV_REST_API_TOKEN", "t")
    assert UpstashClient().url == "https://x.upstash.io"


def test_chat_roundtrip_and_delete(store):
    assert store.load_chat("a") is None
    store.save_chat("a", {"session_id": "s1", "turns": 2, "messages": "[]"})
    assert store.load_chat("a") == {"session_id": "s1", "turns": 2, "messages": "[]"}
    assert store.load_chat("b") is None  # another learner has no chat
    store.delete_chat("a")
    assert store.load_chat("a") is None
    store.delete_chat("a")  # deleting twice is fine


def test_list_grades_returns_only_that_learners(store):
    g1 = store.create_grade("a", {"scenario_id": "x", "scores": [], "feedback": "f", "applied": False, "created_at": now()})
    store.create_grade("b", {"scenario_id": "y", "scores": [], "feedback": "g", "applied": False, "created_at": now()})
    got = dict(store.list_grades("a"))
    assert list(got) == [g1] and got[g1]["feedback"] == "f"
