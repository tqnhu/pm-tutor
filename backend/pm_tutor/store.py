"""Storage: an in-memory store for local runs and a Firestore store.

Paths follow the design doc:
  learners/{learner_id}            (includes skills, goal, misconceptions, summary)
  learners/{learner_id}/sessions/{session_id}
  learners/{learner_id}/sessions/{session_id}/events/{n}
  learners/{learner_id}/grades/{grade_id}
  scenarios/{scenario_id}
  learners/{learner_id}/work/{slot}   (the unfinished case of each type, shared by the learner's devices)
  learners/{learner_id}/claims/{key}  (work only one request may do, such as grading a case)
  deletions/{hashed learner_id}       (accounts being deleted or just deleted; see erase.py)
"""
import copy
import hashlib
import json
import random
import threading
import time
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone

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


def _is_doc_id(value: str) -> bool:
    """Ids come from requests, and Firestore raises on one it cannot use instead of saying it is not there."""
    return (bool(value) and "/" not in value and value not in (".", "..")
            and not (value.startswith("__") and value.endswith("__")) and len(value.encode()) <= 1500)


BUSY_ATTEMPTS = 8  # tries to retire a case that keeps changing


def _pull_outcome(entry: dict | None, pulls_today: int, cap: int) -> str:
    if entry is None:
        return "not_shared"  # a job-ad case, mock or pushback: never pooled
    if entry.get("retired"):
        return "already_pulled"
    if entry.get("reviewed"):
        return "kept"  # the owner looked and kept it
    return "daily_cap" if pulls_today >= cap else "pulled"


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
        self.model_calls = defaultdict(int)
        self.work, self.work_lock = defaultdict(dict), threading.Lock()
        self.claims = {}
        self.reports, self.pulls, self.daily = {}, defaultdict(int), {}
        self.deletions = {}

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

    def change_scenario(self, sid, change):
        """Atomically update a scenario with the fields change(current) returns. Returns the new scenario.
        `change` may run more than once, and may raise to leave the scenario as it is."""
        with self.work_lock:
            fields = change(copy.deepcopy(self.scenarios[sid]))
            self.scenarios[sid].update(copy.deepcopy(fields))
            return copy.deepcopy(self.scenarios[sid])

    def claim(self, lid, key, seconds):
        """Take `key` for this request. Returns a token, or None while someone else holds it.
        The claim lapses after `seconds`, so a request that died does not hold it forever."""
        with self.work_lock:
            held = self.claims.get((lid, key))
            if held and (held["until"] is None or held["until"] > now()):
                return None
            token = uuid.uuid4().hex
            self.claims[(lid, key)] = {"token": token, "until": now() + timedelta(seconds=seconds)}
            return token

    def release(self, lid, key, token):
        """Give the claim up. A claim that lapsed and was taken by someone else is left alone."""
        with self.work_lock:
            if self.claims.get((lid, key), {}).get("token") == token:
                del self.claims[(lid, key)]

    def keep_claim(self, lid, key, token):
        """The work is done for good: the claim no longer lapses."""
        with self.work_lock:
            self.claims[(lid, key)] = {"token": token, "until": None}

    def claim_kept(self, lid, key):
        held = self.claims.get((lid, key))
        return bool(held) and held["until"] is None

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

    # Model calls per UTC day across all learners, for the shared daily limit.
    def count_model_call(self, day):
        with self.work_lock:
            self.model_calls[day] += 1
            return self.model_calls[day]

    def model_calls_on(self, day):
        return self.model_calls[day]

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

    def pool_has_unseen(self, lid, type, difficulty):
        """Is there a case of this type and difficulty that this learner has not had? Changes nothing."""
        return any(c["type"] == type and c["difficulty"] == difficulty and not c["retired"]
                   and fp not in self.pool_seen[lid] for fp, c in self.pool.items())

    def pool_count(self, type, difficulty):
        return sum(1 for c in self.pool.values()
                   if c["type"] == type and c["difficulty"] == difficulty and not c["retired"])

    def pool_seeds(self, type):
        """The seed (situation, business model, sector) of each active pooled case of this type that has one."""
        return [dict(c["seed"]) for c in self.pool.values() if c["type"] == type and not c["retired"] and c.get("seed")]

    def pool_titles(self, type, limit=30, include_retired=False):
        """Titles of the pooled cases of this type, newest first. `include_retired` adds the pulled ones."""
        rows = sorted((c for c in self.pool.values() if c["type"] == type and (include_retired or not c["retired"])),
                      key=lambda c: c["created_at"], reverse=True)
        return [(c["public"] or {}).get("title", "") for c in rows][:limit]

    def pool_retire(self, pool_id):
        if pool_id in self.pool:
            self.pool[pool_id]["retired"] = True

    def pool_get(self, pool_id):
        return copy.deepcopy(self.pool.get(pool_id))

    def pool_restore(self, pool_id):
        """Put a pulled case back, marked as looked at."""
        if pool_id in self.pool:
            self.pool[pool_id].update(retired=False, reviewed=True)

    # Reports from learners, and how many pooled cases they pulled each UTC day.
    def report_create(self, rid, data):
        """False if this report already exists."""
        with self.work_lock:
            if rid in self.reports:
                return False
            self.reports[rid] = copy.deepcopy(data)
            return True

    def report_get(self, rid):
        return copy.deepcopy(self.reports.get(rid))

    def report_update(self, rid, **fields):
        self.reports[rid].update(copy.deepcopy(fields))

    def report_list(self):
        """Newest first."""
        return sorted(((i, copy.deepcopy(r)) for i, r in self.reports.items()), key=lambda x: x[1]["created_at"], reverse=True)

    def pool_pull(self, pool_id, day, cap):
        """Retire a pooled case for a report and count it against the day's cap, in one step. Says what happened."""
        with self.work_lock:
            entry = self.pool.get(pool_id)
            outcome = _pull_outcome(entry, self.pulls[day], cap)
            if outcome == "pulled":
                entry["retired"] = True
                self.pulls[day] += 1
            return outcome

    def spend_daily(self, lid, kind, day, cap):
        """Count one use of `kind` by this learner today. Returns the new count, or None when `cap` is reached."""
        with self.work_lock:
            held = self.daily.get((lid, kind))
            n = (held["n"] if held and held["day"] == day else 0) + 1
            self.daily[(lid, kind)] = {"day": day, "n": n}
            return n if n <= cap else None

    # Account deletion (erase.py). Everything held about one learner, and the record of the request.
    def erase_learner(self, lid, learner_hash):
        with self.work_lock:
            for rid in [i for i, r in self.reports.items() if r.get("learner") == learner_hash]:
                del self.reports[rid]
            gone = {s for s, sc in self.scenarios.items() if sc.get("learner_id") == lid}
            gone |= {g.get("scenario_id") for (owner, _), g in self.grades.items() if owner == lid}
            gone |= {w.get("sid") for w in self.work.get(lid, {}).values()}
            for sid in gone:
                self.scenarios.pop(sid, None)
            for table in (self.sessions, self.events, self.grades, self.claims, self.daily):
                for k in [k for k in table if k[0] == lid]:
                    del table[k]
            for by_learner in (self.learners, self.chats, self.work, self.pool_seen):
                by_learner.pop(lid, None)

    def erase_analytics(self, learner_hash):
        """Nothing to do without an analytics copy; analytics.py overrides this."""

    def deletion_get(self, key):
        return copy.deepcopy(self.deletions.get(key))

    def deletion_set(self, key, data):
        self.deletions[key] = copy.deepcopy(data)

    def deletion_list(self):
        return [(k, copy.deepcopy(v)) for k, v in self.deletions.items()]

    def deletion_remove(self, key):
        self.deletions.pop(key, None)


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
        if not _is_doc_id(sid):
            return None
        snap = self.db.collection("scenarios").document(sid).get()
        return snap.to_dict() if snap.exists else None

    def update_scenario(self, sid, **fields):
        self.db.collection("scenarios").document(sid).update(fields)

    def change_scenario(self, sid, change):
        from google.cloud import firestore
        ref = self.db.collection("scenarios").document(sid)

        @firestore.transactional
        def run(tx):
            current = ref.get(transaction=tx).to_dict()
            fields = change(copy.deepcopy(current))
            if fields:
                tx.update(ref, fields)
            return {**current, **fields}

        return run(self.db.transaction())

    def _claim(self, lid, key):
        return self._learner(lid).collection("claims").document(key)

    def claim(self, lid, key, seconds):
        from google.cloud import firestore
        ref, token = self._claim(lid, key), uuid.uuid4().hex

        @firestore.transactional
        def run(tx):
            snap = ref.get(transaction=tx)
            held = snap.to_dict() if snap.exists else None
            if held and (held["until"] is None or held["until"] > now()):
                return None
            tx.set(ref, {"token": token, "until": now() + timedelta(seconds=seconds)})
            return token

        return run(self.db.transaction())

    def release(self, lid, key, token):
        from google.cloud import firestore
        ref = self._claim(lid, key)

        @firestore.transactional
        def run(tx):
            snap = ref.get(transaction=tx)
            if snap.exists and snap.to_dict()["token"] == token:
                tx.delete(ref)

        run(self.db.transaction())

    def keep_claim(self, lid, key, token):
        self._claim(lid, key).set({"token": token, "until": None})

    def claim_kept(self, lid, key):
        snap = self._claim(lid, key).get()
        return snap.exists and snap.to_dict()["until"] is None

    def create_grade(self, lid, data):
        ref = self._learner(lid).collection("grades").document()
        ref.set(data)
        return ref.id

    def get_grade(self, lid, gid):
        if not _is_doc_id(gid):
            return None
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

    # Model calls per day: usage/{YYYY-MM-DD}. The increment is atomic across instances.
    def count_model_call(self, day):
        from google.cloud import firestore
        ref = self.db.collection("usage").document(day)
        ref.set({"calls": firestore.Increment(1)}, merge=True)
        return ref.get().to_dict()["calls"]

    def model_calls_on(self, day):
        snap = self.db.collection("usage").document(day).get()
        return snap.to_dict()["calls"] if snap.exists else 0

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

    def pool_has_unseen(self, lid, type, difficulty):
        docs = list(self._pool_query(type, difficulty).select([]).stream())
        seen_refs = [self._learner(lid).collection("seen").document(d.id) for d in docs]
        return any(not snap.exists for snap in self.db.get_all(seen_refs)) if seen_refs else False

    def pool_count(self, type, difficulty):
        return list(self._pool_query(type, difficulty).count().get())[0][0].value

    def pool_seeds(self, type):
        """The seed (situation, business model, sector) of each active pooled case of this type that has one."""
        docs = self.db.collection("case_pool").where("type", "==", type).where("retired", "==", False).select(["seed"]).stream()
        return [d.to_dict()["seed"] for d in docs if (d.to_dict() or {}).get("seed")]

    def pool_titles(self, type, limit=30, include_retired=False):
        """Titles of the pooled cases of this type, newest first. Reads only the title and date."""
        query = self.db.collection("case_pool").where("type", "==", type)
        if not include_retired:
            query = query.where("retired", "==", False)
        docs = query.select(["public.title", "created_at"]).stream()
        rows = sorted((d.to_dict() for d in docs), key=lambda r: str(r.get("created_at")), reverse=True)
        return [((r.get("public") or {}).get("title") or "") for r in rows][:limit]

    def pool_retire(self, pool_id):
        self.db.collection("case_pool").document(pool_id).update({"retired": True})

    def pool_get(self, pool_id):
        snap = self.db.collection("case_pool").document(pool_id).get()
        return snap.to_dict() if snap.exists else None

    def pool_restore(self, pool_id):
        self.db.collection("case_pool").document(pool_id).update({"retired": False, "reviewed": True})

    # Reports: reports/{id}. Pulls per day are kept apart from usage/{day}, which holds the model call count.
    def report_create(self, rid, data):
        from google.api_core.exceptions import AlreadyExists
        try:
            self.db.collection("reports").document(rid).create(data)
        except AlreadyExists:
            return False
        return True

    def report_get(self, rid):
        snap = self.db.collection("reports").document(rid).get()
        return snap.to_dict() if snap.exists else None

    def report_update(self, rid, **fields):
        self.db.collection("reports").document(rid).update(fields)

    def report_list(self):
        docs = self.db.collection("reports").order_by("created_at", direction="DESCENDING").stream()
        return [(d.id, d.to_dict()) for d in docs]

    # No transaction: reports arriving together would queue on the counter for seconds. Instead the case is retired
    # only if it has not changed since it was read, so one report wins it, and that one takes the next number from
    # the counter. A number past the cap puts the case back.
    def pool_pull(self, pool_id, day, cap):
        from google.api_core.exceptions import Aborted, FailedPrecondition
        from google.cloud import firestore
        case = self.db.collection("case_pool").document(pool_id)
        count = self.db.collection("report_pulls").document(day)
        for _ in range(BUSY_ATTEMPTS):
            entry, pulls = case.get(), count.get()
            outcome = _pull_outcome(entry.to_dict() if entry.exists else None,
                                    pulls.to_dict()["n"] if pulls.exists else 0, cap)
            if outcome != "pulled":
                return outcome
            try:
                case.update({"retired": True}, option=self.db.write_option(last_update_time=entry.update_time))
            except (Aborted, FailedPrecondition):  # another report, or a learner being served it, got there first
                continue
            if count.set({"n": firestore.Increment(1)}, merge=True).transform_results[0].integer_value <= cap:
                return "pulled"
            case.update({"retired": False})
            return "daily_cap"
        raise RuntimeError("the case kept changing")

    # Per learner daily counts: learners/{lid}/daily/{kind}-{day}, apart from the learner record so that saving
    # the record cannot undo a count. The increment is atomic and answers with its own result, so requests at the
    # same moment each get a different number. Refused uses are counted too.
    def spend_daily(self, lid, kind, day, cap):
        from google.cloud import firestore
        ref = self._learner(lid).collection("daily").document(f"{kind}-{day}")
        written = ref.set({"n": firestore.Increment(1)}, merge=True)
        n = written.transform_results[0].integer_value
        return n if n <= cap else None

    def erase_learner(self, lid, learner_hash):
        learner = self._learner(lid)
        for d in self.db.collection("reports").where("learner", "==", learner_hash).stream():
            d.reference.delete()
        # Scenarios are not stored under the learner. Grades and work are read first, to catch any they name.
        ids = {d.id for d in self.db.collection("scenarios").where("learner_id", "==", lid).select([]).stream()}
        ids |= {d.to_dict().get("scenario_id") for d in learner.collection("grades").stream()}
        ids |= {w.get("sid") for w in self.get_work(lid).values()}
        for sid in filter(None, ids):
            self.db.collection("scenarios").document(sid).delete()
        # Every subcollection, including sessions/reports/events, whose session document was never created.
        self.db.recursive_delete(learner)
        if learner.get().exists or any(True for c in learner.collections() for _ in c.list_documents()):
            raise RuntimeError("learner data is still there after deleting it")

    def erase_analytics(self, learner_hash):
        """Nothing to do without an analytics copy; analytics.py overrides this."""

    def _deletion(self, key):
        return self.db.collection("deletions").document(key)

    def deletion_get(self, key):
        snap = self._deletion(key).get()
        return snap.to_dict() if snap.exists else None

    def deletion_set(self, key, data):
        self._deletion(key).set(data)

    def deletion_list(self):
        return [(d.id, d.to_dict()) for d in self.db.collection("deletions").stream()]

    def deletion_remove(self, key):
        self._deletion(key).delete()


# ---- JSON that keeps datetimes, for documents stored as one string ----------------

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
