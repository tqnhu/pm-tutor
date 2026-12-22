"""Storage: an in-memory store for local runs and a Firestore store.

Paths follow the design doc:
  learners/{learner_id}            (includes skills, goal, misconceptions, summary)
  learners/{learner_id}/sessions/{session_id}
  learners/{learner_id}/sessions/{session_id}/events/{n}
  learners/{learner_id}/grades/{grade_id}
  scenarios/{scenario_id}
  learners/{learner_id}/work/{slot}   (the unfinished case of each type, shared by the learner's devices)
"""
import copy
import hashlib
import json
import os
import random
import threading
import time
import urllib.request
import uuid
from collections import defaultdict
from datetime import datetime, timezone

from .skills import IN_SCOPE, INITIAL_MASTERY


def now() -> datetime:
    return datetime.now(timezone.utc)


def backfill(learner: dict) -> dict:
    """Bring a learner saved by an older version up to date (new skills, goal)."""
    for s in IN_SCOPE:
        learner["skills"].setdefault(s, {"mastery": INITIAL_MASTERY, "evidence_count": 0,
                                         "last_practiced": None, "next_review": now()})
    learner.setdefault("goal", None)
    return learner


def case_fingerprint(public: dict) -> str:
    """Stable id for a pooled case, from its public text, so the same case is never pooled twice."""
    return hashlib.sha256(json.dumps(public, sort_keys=True).encode()).hexdigest()[:20]


def new_learner() -> dict:
    t = now()
    return {
        "skills": {
            s: {"mastery": INITIAL_MASTERY, "evidence_count": 0,
                "last_practiced": None, "next_review": t}
            for s in IN_SCOPE
        },
        "misconceptions": [],
        "goal": None,
        "summary": "",
        "created_at": t,
    }


class MemoryStore:
    def __init__(self):
        self.learners, self.sessions, self.scenarios, self.grades = {}, {}, {}, {}
        self.events = defaultdict(list)
        self.chats = {}
        self.pool, self.pool_seen = {}, defaultdict(set)
        self.work, self.work_lock = defaultdict(dict), threading.Lock()

    def get_learner(self, lid):
        if lid not in self.learners:
            self.learners[lid] = new_learner()
        return backfill(copy.deepcopy(self.learners[lid]))

    def save_learner(self, lid, data):
        self.learners[lid] = copy.deepcopy(data)

    def start_session(self, lid):
        sid = uuid.uuid4().hex[:12]
        self.sessions[(lid, sid)] = {"started_at": now(), "ended_at": None,
                                     "scenario_id": None, "turn_count": 0}
        return sid

    def end_session(self, lid, sid, turn_count):
        self.sessions[(lid, sid)].update(ended_at=now(), turn_count=turn_count)

    def add_event(self, lid, sid, kind, content):
        self.events[(lid, sid)].append({"ts": now(), "kind": kind, "content": content})

    def create_scenario(self, data):
        sid = uuid.uuid4().hex[:12]
        self.scenarios[sid] = copy.deepcopy(data)
        return sid

    def get_scenario(self, sid):
        return copy.deepcopy(self.scenarios[sid]) if sid in self.scenarios else None

    def update_scenario(self, sid, **fields):
        self.scenarios[sid].update(copy.deepcopy(fields))

    def create_grade(self, lid, data):
        gid = uuid.uuid4().hex[:12]
        self.grades[(lid, gid)] = copy.deepcopy(data)
        return gid

    def get_grade(self, lid, gid):
        g = self.grades.get((lid, gid))
        return copy.deepcopy(g) if g else None

    def update_grade(self, lid, gid, **fields):
        self.grades[(lid, gid)].update(fields)

    def list_grades(self, lid, limit=None):
        """Newest first. `limit` keeps only the newest N."""
        rows = [(g, copy.deepcopy(d)) for (l, g), d in self.grades.items() if l == lid]
        rows.sort(key=lambda r: r[1].get("created_at") or now(), reverse=True)
        return rows[:limit] if limit else rows

    def delete_grade(self, lid, gid):
        self.grades.pop((lid, gid), None)

    def delete_scenario(self, sid):
        self.scenarios.pop(sid, None)

    # The tutor chat in progress, one per learner, so any server instance can continue it.
    def save_chat(self, lid, data):
        self.chats[lid] = copy.deepcopy(data)

    def load_chat(self, lid):
        return copy.deepcopy(self.chats.get(lid))

    def delete_chat(self, lid):
        self.chats.pop(lid, None)

    # Unfinished work, one record per slot (a case type, or "mock").
    def get_work(self, lid):
        return copy.deepcopy(self.work.get(lid, {}))

    def update_work(self, lid, slot, change):
        """Atomically replace one record with change(current); None means absent. Returns the new record.
        `change` may run more than once, and may raise to leave the record as it is."""
        with self.work_lock:
            new = change(copy.deepcopy(self.work[lid].get(slot)))
            if new is None:
                self.work[lid].pop(slot, None)
            else:
                self.work[lid][slot] = copy.deepcopy(new)
            return new

    # Pool of verified cases. A case is made-up content, so any learner can be served a copy.
    def pool_add(self, case, seen_by=None):
        fp = case_fingerprint(case["public"])
        if fp in self.pool:
            return None
        self.pool[fp] = {**copy.deepcopy(case), "served_count": 0, "retired": False, "created_at": now()}
        if seen_by:
            self.pool_seen[seen_by].add(fp)
        return fp

    def pool_take(self, lid, type, difficulty):
        """The least-served case of this type and difficulty that this learner has not had, or None."""
        free = [(c["served_count"], fp) for fp, c in self.pool.items()
                if c["type"] == type and c["difficulty"] == difficulty and not c["retired"]
                and fp not in self.pool_seen[lid]]
        if not free:
            return None
        _, fp = min(free)
        self.pool[fp]["served_count"] += 1
        self.pool_seen[lid].add(fp)
        return {**copy.deepcopy(self.pool[fp]), "id": fp}

    def pool_count(self, type, difficulty):
        return sum(1 for c in self.pool.values()
                   if c["type"] == type and c["difficulty"] == difficulty and not c["retired"])

    def pool_retire(self, pool_id):
        if pool_id in self.pool:
            self.pool[pool_id]["retired"] = True


class FirestoreStore:
    def __init__(self, project=None):
        from google.cloud import firestore  # imported lazily so tests need no GCP libs
        self.db = firestore.Client(project=project)

    def _learner(self, lid):
        return self.db.collection("learners").document(lid)

    def get_learner(self, lid):
        ref = self._learner(lid)
        snap = ref.get()
        if snap.exists:
            return backfill(snap.to_dict())
        data = new_learner()
        ref.set(data)
        return data

    def save_learner(self, lid, data):
        self._learner(lid).set(data)

    def start_session(self, lid):
        ref = self._learner(lid).collection("sessions").document()
        ref.set({"started_at": now(), "ended_at": None, "scenario_id": None, "turn_count": 0})
        return ref.id

    def end_session(self, lid, sid, turn_count):
        self._learner(lid).collection("sessions").document(sid).update(
            {"ended_at": now(), "turn_count": turn_count})

    def add_event(self, lid, sid, kind, content):
        # Time-ordered id plus a random suffix: unique across instances and restarts, sorts by time.
        eid = f"{time.time_ns():020d}-{uuid.uuid4().hex[:6]}"
        (self._learner(lid).collection("sessions").document(sid)
         .collection("events").document(eid)
         .set({"ts": now(), "kind": kind, "content": str(content)[:20000]}))

    def create_scenario(self, data):
        ref = self.db.collection("scenarios").document()
        ref.set(data)
        return ref.id

    def get_scenario(self, sid):
        snap = self.db.collection("scenarios").document(sid).get()
        return snap.to_dict() if snap.exists else None

    def update_scenario(self, sid, **fields):
        self.db.collection("scenarios").document(sid).update(fields)

    def create_grade(self, lid, data):
        ref = self._learner(lid).collection("grades").document()
        ref.set(data)
        return ref.id

    def get_grade(self, lid, gid):
        snap = self._learner(lid).collection("grades").document(gid).get()
        return snap.to_dict() if snap.exists else None

    def update_grade(self, lid, gid, **fields):
        self._learner(lid).collection("grades").document(gid).update(fields)

    def list_grades(self, lid, limit=None):
        """Newest first. With a limit Firestore reads only that many documents."""
        q = self._learner(lid).collection("grades").order_by("created_at", direction="DESCENDING")
        if limit:
            q = q.limit(limit)
        return [(d.id, d.to_dict()) for d in q.stream()]

    def delete_grade(self, lid, gid):
        self._learner(lid).collection("grades").document(gid).delete()

    def delete_scenario(self, sid):
        self.db.collection("scenarios").document(sid).delete()

    def _chat(self, lid):
        return self._learner(lid).collection("state").document("chat")

    def save_chat(self, lid, data):
        self._chat(lid).set({"data": dumps(data), "updated_at": now()})

    def load_chat(self, lid):
        snap = self._chat(lid).get()
        return loads(snap.to_dict()["data"]) if snap.exists else None

    def delete_chat(self, lid):
        self._chat(lid).delete()

    def get_work(self, lid):
        return {d.id: loads(d.to_dict()["data"]) for d in self._learner(lid).collection("work").stream()}

    def update_work(self, lid, slot, change):
        from google.cloud import firestore
        ref = self._learner(lid).collection("work").document(slot)

        @firestore.transactional
        def run(tx):
            snap = ref.get(transaction=tx)
            new = change(loads(snap.to_dict()["data"]) if snap.exists else None)
            if new is None:
                tx.delete(ref)
            else:
                tx.set(ref, {"data": dumps(new), "updated_at": now()})
            return new

        return run(self.db.transaction())

    # Pool of verified cases: case_pool/{fingerprint}, and learners/{lid}/seen/{fingerprint}.
    # take() needs a composite index on case_pool (type, difficulty, retired, rand); see deploy/setup.sh.
    def pool_add(self, case, seen_by=None):
        from google.api_core.exceptions import AlreadyExists
        fp = case_fingerprint(case["public"])
        try:
            self.db.collection("case_pool").document(fp).create(
                {**case, "served_count": 0, "retired": False, "rand": random.random(), "created_at": now()})
        except AlreadyExists:
            return None
        if seen_by:
            self._learner(seen_by).collection("seen").document(fp).set({"at": now()})
        return fp

    def _pool_query(self, type, difficulty):
        return (self.db.collection("case_pool").where("type", "==", type)
                .where("difficulty", "==", difficulty).where("retired", "==", False))

    def pool_take(self, lid, type, difficulty):
        from google.cloud import firestore
        base, r = self._pool_query(type, difficulty), random.random()
        docs = list(base.where("rand", ">=", r).order_by("rand").limit(10).stream())
        if len(docs) < 10:  # wrap around so a high random start still finds the low end
            docs += list(base.where("rand", "<", r).order_by("rand").limit(10 - len(docs)).stream())
        if not docs:
            return None
        seen_refs = [self._learner(lid).collection("seen").document(d.id) for d in docs]
        seen = {snap.id for snap in self.db.get_all(seen_refs) if snap.exists}
        free = [d for d in docs if d.id not in seen]
        if not free:
            return None
        pick = min(free, key=lambda d: d.to_dict().get("served_count", 0))
        pick.reference.update({"served_count": firestore.Increment(1)})
        self._learner(lid).collection("seen").document(pick.id).set({"at": now()})
        return {**pick.to_dict(), "id": pick.id}

    def pool_count(self, type, difficulty):
        return list(self._pool_query(type, difficulty).count().get())[0][0].value

    def pool_retire(self, pool_id):
        self.db.collection("case_pool").document(pool_id).update({"retired": True})


# ---- Redis over HTTP (Upstash, as installed from the Vercel Marketplace) ----------------

def _encode(o):
    if isinstance(o, datetime):
        return {"__dt": o.isoformat()}
    raise TypeError(f"cannot store {type(o).__name__}")


def _decode(d):
    return datetime.fromisoformat(d["__dt"]) if set(d) == {"__dt"} else d


def dumps(data) -> str:
    return json.dumps(data, default=_encode)


def loads(text: str):
    return json.loads(text, object_hook=_decode)


class UpstashClient:
    """Sends one Redis command to an Upstash REST endpoint: client(["GET", "key"]) -> result."""

    def __init__(self, url=None, token=None):
        self.url = (url or os.environ.get("UPSTASH_REDIS_REST_URL") or os.environ.get("KV_REST_API_URL") or "").rstrip("/")
        self.token = token or os.environ.get("UPSTASH_REDIS_REST_TOKEN") or os.environ.get("KV_REST_API_TOKEN")
        if not self.url or not self.token:
            raise RuntimeError("Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN "
                               "(or KV_REST_API_URL and KV_REST_API_TOKEN).")

    def __call__(self, command: list):
        req = urllib.request.Request(
            self.url, data=json.dumps(command).encode(), method="POST",
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=10) as r:
            body = json.loads(r.read())
        if "error" in body:
            raise RuntimeError(f"redis: {body['error']}")
        return body.get("result")


class RedisStore:
    """Same interface as MemoryStore, but shared between serverless instances.

    Each document is one JSON string. Updates are read-modify-write, which is fine for one learner
    using the app at a time; use Firestore transactions if you need concurrent writers."""

    EVENT_TTL = 30 * 24 * 3600

    def __init__(self, client=None):
        self.r = client or UpstashClient()

    def _get(self, key):
        raw = self.r(["GET", key])
        return loads(raw) if raw else None

    def _set(self, key, data):
        self.r(["SET", key, dumps(data)])

    def get_learner(self, lid):
        data = self._get(f"learner:{lid}")
        if data is None:
            data = new_learner()
            self._set(f"learner:{lid}", data)
        return backfill(data)

    def save_learner(self, lid, data):
        self._set(f"learner:{lid}", data)

    def start_session(self, lid):
        sid = uuid.uuid4().hex[:12]
        self._set(f"session:{lid}:{sid}", {"started_at": now(), "ended_at": None, "scenario_id": None, "turn_count": 0})
        return sid

    def end_session(self, lid, sid, turn_count):
        key = f"session:{lid}:{sid}"
        data = self._get(key) or {}
        data.update(ended_at=now(), turn_count=turn_count)
        self._set(key, data)

    def add_event(self, lid, sid, kind, content):
        key = f"events:{lid}:{sid}"
        self.r(["RPUSH", key, dumps({"ts": now(), "kind": kind, "content": str(content)[:20000]})])
        self.r(["EXPIRE", key, str(self.EVENT_TTL)])

    def create_scenario(self, data):
        sid = uuid.uuid4().hex[:12]
        self._set(f"scenario:{sid}", data)
        return sid

    def get_scenario(self, sid):
        return self._get(f"scenario:{sid}")

    def update_scenario(self, sid, **fields):
        data = self._get(f"scenario:{sid}")
        if data is None:
            raise KeyError(sid)
        data.update(fields)
        self._set(f"scenario:{sid}", data)

    def create_grade(self, lid, data):
        gid = uuid.uuid4().hex[:12]
        self._set(f"grade:{lid}:{gid}", data)
        created = data.get("created_at")
        self.r(["ZADD", f"gradeidx:{lid}", str(created.timestamp() if created else now().timestamp()), gid])
        return gid

    def get_grade(self, lid, gid):
        return self._get(f"grade:{lid}:{gid}")

    def update_grade(self, lid, gid, **fields):
        data = self._get(f"grade:{lid}:{gid}")
        if data is None:
            raise KeyError(gid)
        data.update(fields)
        self._set(f"grade:{lid}:{gid}", data)

    def _index_grades(self, lid):
        """Grades made before the index existed are found once with KEYS and added to it."""
        if self.r(["GET", f"gradeidx_ok:{lid}"]):
            return
        for k in self.r(["KEYS", f"grade:{lid}:*"]) or []:
            data = self._get(k)
            if data:
                created = data.get("created_at")
                self.r(["ZADD", f"gradeidx:{lid}", str(created.timestamp() if created else 0), k.rsplit(":", 1)[1]])
        self.r(["SET", f"gradeidx_ok:{lid}", "1"])

    def list_grades(self, lid, limit=None):
        """Newest first, from the sorted index: no KEYS scan, and a limit reads only that many grades."""
        self._index_grades(lid)
        ids = self.r(["ZREVRANGE", f"gradeidx:{lid}", "0", str((limit or 100000) - 1)]) or []
        if not ids:
            return []
        raws = self.r(["MGET", *[f"grade:{lid}:{g}" for g in ids]]) or []
        return [(g, loads(raw)) for g, raw in zip(ids, raws) if raw]

    def delete_grade(self, lid, gid):
        self.r(["DEL", f"grade:{lid}:{gid}"])
        self.r(["ZREM", f"gradeidx:{lid}", gid])

    def delete_scenario(self, sid):
        self.r(["DEL", f"scenario:{sid}"])

    CHAT_TTL = 7 * 24 * 3600  # an abandoned chat expires on its own

    def save_chat(self, lid, data):
        self._set(f"chat:{lid}", data)
        self.r(["EXPIRE", f"chat:{lid}", str(self.CHAT_TTL)])

    def load_chat(self, lid):
        return self._get(f"chat:{lid}")

    def delete_chat(self, lid):
        self.r(["DEL", f"chat:{lid}"])

    # Unfinished work: the hash work:{lid}, one field per slot. Two devices can save at the same moment,
    # so a write goes through a script that only applies if the field still holds what was read.
    SWAP = ("if (redis.call('HGET', KEYS[1], ARGV[1]) or '') ~= ARGV[2] then return 0 end "
            "if ARGV[3] == '' then redis.call('HDEL', KEYS[1], ARGV[1]) "
            "else redis.call('HSET', KEYS[1], ARGV[1], ARGV[3]) end return 1")

    def get_work(self, lid):
        flat = self.r(["HGETALL", f"work:{lid}"]) or []
        return {slot: loads(raw) for slot, raw in zip(flat[::2], flat[1::2])}

    def update_work(self, lid, slot, change):
        for _ in range(5):
            old = self.r(["HGET", f"work:{lid}", slot]) or ""
            new = change(loads(old) if old else None)
            if self.r(["EVAL", self.SWAP, "1", f"work:{lid}", slot, old, "" if new is None else dumps(new)]):
                return new
        raise RuntimeError("could not save: the record kept changing")

    # Pool of verified cases. pool_case:{id} holds the case, pool:{type}:{difficulty} is a sorted set
    # scored by times served, pool_fp dedupes, seen:{lid} lists what a learner has had. Every step
    # is one atomic command, so concurrent serverless instances do not need read-modify-write.
    SEEN_TTL = 90 * 24 * 3600
    POOL_WINDOW = 20

    def _mark_seen(self, lid, fp):
        self.r(["SADD", f"seen:{lid}", fp])
        self.r(["EXPIRE", f"seen:{lid}", str(self.SEEN_TTL)])

    def pool_add(self, case, seen_by=None):
        fp = case_fingerprint(case["public"])
        if not self.r(["SADD", "pool_fp", fp]):
            return None
        self._set(f"pool_case:{fp}", {**case, "retired": False, "created_at": now()})
        self.r(["ZADD", f"pool:{case['type']}:{case['difficulty']}", "0", fp])
        if seen_by:
            self._mark_seen(seen_by, fp)
        return fp

    def pool_take(self, lid, type, difficulty):
        key = f"pool:{type}:{difficulty}"
        ids = self.r(["ZRANGE", key, "0", str(self.POOL_WINDOW - 1)]) or []
        if not ids:
            return None
        seen = self.r(["SMISMEMBER", f"seen:{lid}", *ids]) or [0] * len(ids)
        for fp, was_seen in zip(ids, seen):
            if was_seen:
                continue
            case = self._get(f"pool_case:{fp}")
            if case is None:  # the case is gone, so drop it from the index
                self.r(["ZREM", key, fp])
                continue
            self.r(["ZINCRBY", key, "1", fp])
            self._mark_seen(lid, fp)
            return {**case, "id": fp}
        return None

    def pool_count(self, type, difficulty):
        return int(self.r(["ZCARD", f"pool:{type}:{difficulty}"]) or 0)

    def pool_retire(self, pool_id):
        case = self._get(f"pool_case:{pool_id}")
        if case is not None:
            self.r(["ZREM", f"pool:{case['type']}:{case['difficulty']}", pool_id])
            case["retired"] = True
            self._set(f"pool_case:{pool_id}", case)
