"""Unfinished work, shared between a learner's devices.

There is one record per slot: each practice case type, stakeholder pushback, and the mock interview.
The record points at the scenario and holds what the learner has typed but not sent. The scenario
itself stays the only copy of the case and of the conversation, so those cannot go stale.

Every write bumps `version`. A device saves against the version it last saw, so a device that has
fallen behind is refused instead of overwriting newer text."""
import json

from .skills import CHAT_TYPES, MAX_INTERVIEW_QUESTIONS, MAX_MOCK_ANSWERS, MAX_PUSHBACK_REPLIES
from .store import now

MAX_DRAFT_BYTES = 40_000
# What a draft may hold, and the type of each value.
DRAFT_FIELDS = {"picks": list, "why": str, "parts": list, "summarising": bool, "reply": str,
                "elapsed": int, "paused": bool, "auto": bool}
META_FIELDS = ("difficulty", "focus_skill", "retake", "revision")


class Conflict(Exception):
    """The record moved on, or the work is finished. `work` is what the server holds now, or None."""

    def __init__(self, work=None):
        super().__init__("This was changed on another device.")
        self.work = work


def slot_of(scenario: dict) -> str:
    return "mock" if scenario["type"] == "mock_interview" else scenario["type"]


def _clean(draft: dict) -> dict:
    out = {k: v for k, v in draft.items() if k in DRAFT_FIELDS and isinstance(v, DRAFT_FIELDS[k])}
    if len(json.dumps(out)) > MAX_DRAFT_BYTES:
        raise ValueError("That draft is too long to save.")
    return out


def _meta(meta: dict) -> dict:
    return {k: meta[k] for k in META_FIELDS if meta.get(k) is not None}


def _record(sid, version, meta, draft, writer=""):
    return {"sid": sid, "version": version, "meta": meta, "draft": draft, "writer": writer, "updated_at": now()}


def start(store, lid: str, sid: str, meta: dict | None = None) -> int:
    """A new case takes over its slot. Returns the record's version."""
    slot = slot_of(store.get_scenario(sid))
    new = store.update_work(lid, slot, lambda cur: _record(
        sid, (cur or {}).get("version", 0) + 1, _meta(meta or {}), {}))
    return new["version"]


def clear(store, lid: str, sid: str, slot: str):
    """Remove the record, but only if it still points at this case: a newer case is left alone."""
    store.update_work(lid, slot, lambda cur: None if cur and cur["sid"] == sid else cur)


def _view(store, lid, slot, rec) -> dict | None:
    """What a device needs to carry on, or None when the case is gone or already graded."""
    sc = store.get_scenario(rec["sid"])
    if sc is None or sc.get("learner_id") != lid or sc.get("graded"):
        return None
    turns = [{"q": e["q"], "a": e["a"]} for e in sc.get("transcript", [])]
    out = {"slot": slot, "sid": rec["sid"], "type": sc["type"], "version": rec["version"], "writer": rec["writer"],
           "draft": rec["draft"], "public": sc["public"], "turns": turns, **rec["meta"]}
    if sc["type"] in CHAT_TYPES:
        limit = MAX_PUSHBACK_REPLIES if sc["type"] == "pushback" else MAX_MOCK_ANSWERS
        done = len(turns) >= limit
        out.update(done=done, pending="" if done else sc.get("pending_question", ""))
    elif sc["type"] == "interview":
        out["questions_left"] = MAX_INTERVIEW_QUESTIONS - len(turns)
    return out


def current(store, lid: str, slot: str) -> dict | None:
    rec = store.get_work(lid).get(slot)
    return _view(store, lid, slot, rec) if rec else None


def listing(store, lid: str) -> list[dict]:
    views = (_view(store, lid, slot, rec) for slot, rec in store.get_work(lid).items())
    return [v for v in views if v]


def save(store, lid: str, slot: str, sid: str, base: int, draft: dict, writer: str = "",
         meta: dict | None = None) -> int:
    """Save a draft made on top of version `base` (0: the server had no record). Returns the new version.

    A draft written before this feature has no record yet; it is taken in if the case is the learner's,
    ungraded, and the slot is free."""
    draft = _clean(draft)
    sc = store.get_scenario(sid)
    if sc is None or sc.get("learner_id") != lid or sc.get("graded") or slot_of(sc) != slot:
        raise Conflict(current(store, lid, slot))

    def change(cur):
        if cur is None:
            if base:  # it had a record once, so it was finished or discarded elsewhere
                raise Conflict()
            return _record(sid, 1, _meta(meta or {}), draft, writer)
        if cur["sid"] != sid or cur["version"] != base:
            raise Conflict()
        return _record(sid, base + 1, cur["meta"], draft, writer)

    try:
        return store.update_work(lid, slot, change)["version"]
    except Conflict:
        raise Conflict(current(store, lid, slot)) from None
