import json
from datetime import timedelta

import pytest

from pm_tutor.store import MemoryStore, RedisStore, UpstashClient, now


class FakeRedis:
    """The few Redis commands RedisStore uses, over a dict. Values go through JSON text like the real thing."""

    def __init__(self):
        self.kv, self.lists, self.ttl, self.zsets, self.commands = {}, {}, {}, {}, []
        self.sets, self.hashes = {}, {}

    def __call__(self, cmd):
        op, key, *rest = cmd
        self.commands.append(op)
        if op == "ZADD":
            self.zsets.setdefault(key, {})[rest[1]] = float(rest[0])
            return 1
        if op == "ZREM":
            return 1 if self.zsets.get(key, {}).pop(rest[0], None) is not None else 0
        if op == "ZREVRANGE":
            ids = sorted(self.zsets.get(key, {}), key=lambda m: self.zsets[key][m], reverse=True)
            return ids[int(rest[0]): int(rest[1]) + 1]
        if op == "MGET":
            return [self.kv.get(k) for k in [key, *rest]]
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
        if op == "SADD":
            members = self.sets.setdefault(key, set())
            before = len(members)
            members.update(rest)
            return len(members) - before
        if op == "SMISMEMBER":
            return [1 if m in self.sets.get(key, set()) else 0 for m in rest]
        if op == "ZINCRBY":
            z = self.zsets.setdefault(key, {})
            z[rest[1]] = z.get(rest[1], 0.0) + float(rest[0])
            return str(z[rest[1]])
        if op == "ZCARD":
            return len(self.zsets.get(key, {}))
        if op == "ZRANGE":
            order = sorted(self.zsets.get(key, {}).items(), key=lambda kv: (kv[1], kv[0]))
            return [m for m, _ in order][int(rest[0]):int(rest[1]) + 1]
        if op == "HGET":
            return self.hashes.get(key, {}).get(rest[0])
        if op == "HGETALL":
            return [x for kv in self.hashes.get(key, {}).items() for x in kv]
        if op == "EVAL":  # RedisStore.SWAP: set or delete a hash field only if it still holds the old value
            assert key == RedisStore.SWAP
            _, name, field, old, new = rest
            h = self.hashes.setdefault(name, {})
            if h.get(field, "") != old:
                return 0
            if new:
                h[field] = new
            else:
                h.pop(field, None)
            return 1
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


# ---- case pool ------------------------------------------------------------------------

def pool_case(n, type="prioritization", difficulty="easy"):
    return {"type": type, "difficulty": difficulty, "skills": ["prio.tradeoffs"], "public": {"title": f"Case {n}"},
            "private": {"answer_key": {"top3": ["a", "b", "c"]}}, "verifier_notes": "fine", "version": 1}


def test_pool_add_dedupes_and_counts_per_bucket(store):
    assert store.pool_add(pool_case(1))
    assert store.pool_add(pool_case(1)) is None  # same public text
    store.pool_add(pool_case(2))
    store.pool_add(pool_case(3, difficulty="hard"))
    assert store.pool_count("prioritization", "easy") == 2
    assert store.pool_count("prioritization", "hard") == 1
    assert store.pool_count("prioritization", "medium") == 0


def test_pool_take_serves_least_served_and_never_repeats_for_a_learner(store):
    for n in (1, 2, 3):
        store.pool_add(pool_case(n))
    first = [store.pool_take("a", "prioritization", "easy")["public"]["title"] for _ in range(3)]
    assert sorted(first) == ["Case 1", "Case 2", "Case 3"]
    assert store.pool_take("a", "prioritization", "easy") is None  # learner a has had them all
    # another learner still gets cases, least-served first (all equal here, so any of them)
    got = store.pool_take("b", "prioritization", "easy")
    assert got["public"]["title"] in first and got["private"]["answer_key"]["top3"] == ["a", "b", "c"] and got["id"]
    assert store.pool_take("b", "prioritization", "hard") is None  # other bucket is empty


def test_pool_spreads_serves_across_cases(store):
    for n in (1, 2):
        store.pool_add(pool_case(n))
    titles = [store.pool_take(lid, "prioritization", "easy")["public"]["title"] for lid in ("a", "b")]
    assert sorted(titles) == ["Case 1", "Case 2"]  # the second learner is not handed the case just served


def test_pool_creator_does_not_get_their_own_case_back(store):
    store.pool_add(pool_case(1), seen_by="a")
    assert store.pool_take("a", "prioritization", "easy") is None
    assert store.pool_take("b", "prioritization", "easy")["public"]["title"] == "Case 1"


def test_pool_retired_cases_are_not_served(store):
    pid = store.pool_add(pool_case(1))
    store.pool_retire(pid)
    assert store.pool_count("prioritization", "easy") == 0
    assert store.pool_take("a", "prioritization", "easy") is None


def test_redis_pool_drops_an_index_entry_whose_case_is_gone():
    fake = FakeRedis()
    s = RedisStore(fake)
    pid = s.pool_add(pool_case(1))
    s.pool_add(pool_case(2))
    fake.kv.pop(f"pool_case:{pid}")
    got = s.pool_take("a", "prioritization", "easy")
    assert got["public"]["title"] == "Case 2" and s.pool_count("prioritization", "easy") == 1
    assert fake.ttl["seen:a"] == RedisStore.SEEN_TTL


def test_grades_list_newest_first_with_a_limit_and_can_be_deleted(store):
    ids = [store.create_grade("a", {"scores": [], "created_at": now() + timedelta(seconds=i)}) for i in range(5)]
    store.create_grade("b", {"scores": [], "created_at": now()})
    assert [g for g, _ in store.list_grades("a")] == ids[::-1]
    assert [g for g, _ in store.list_grades("a", 2)] == ids[:2:-1]
    store.delete_grade("a", ids[4])
    store.delete_grade("a", "missing")  # deleting twice is fine
    assert ids[4] not in [g for g, _ in store.list_grades("a")] and store.get_grade("a", ids[4]) is None
    sid = store.create_scenario({"type": "strategy"})
    store.delete_scenario(sid)
    assert store.get_scenario(sid) is None


def test_redis_lists_grades_from_its_index_and_finds_older_grades_once():
    fake = FakeRedis()
    s = RedisStore(fake)
    old = "oldgrade0001"  # written before the index existed: no ZADD
    from pm_tutor.store import dumps
    fake.kv[f"grade:a:{old}"] = dumps({"scores": [], "created_at": now() - timedelta(days=1)})
    new = s.create_grade("a", {"scores": [], "created_at": now()})
    assert [g for g, _ in s.list_grades("a")] == [new, old]
    fake.commands.clear()
    assert [g for g, _ in s.list_grades("a", 1)] == [new]
    assert "KEYS" not in fake.commands and fake.commands.count("MGET") == 1  # no scan, one read for the page
