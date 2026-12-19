"""Storage: an in-memory store for local runs and a Firestore store.

Paths follow the design doc:
  learners/{learner_id}            (includes skills, goal, misconceptions, summary)
  learners/{learner_id}/sessions/{session_id}
  learners/{learner_id}/sessions/{session_id}/events/{n}
  learners/{learner_id}/grades/{grade_id}
  scenarios/{scenario_id}
"""
import copy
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


class FirestoreStore:
    def __init__(self, project=None):
        from google.cloud import firestore  # imported lazily so tests need no GCP libs
        self.db = firestore.Client(project=project)
        self._counters = defaultdict(int)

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
        n = self._counters[(lid, sid)]
        self._counters[(lid, sid)] += 1
        (self._learner(lid).collection("sessions").document(sid)
         .collection("events").document(f"{n:06d}")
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
