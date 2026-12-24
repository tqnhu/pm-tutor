"""Per-learner daily limits on model-backed work, kept on the learner record.

The coach has its own counter (coach.py). This one covers writing new cases and tutor chat, so one
learner cannot run up the model bill. Cases taken from the shared pool cost no model call and are
not counted. Counts reset each UTC day; caps come from CASE_DAILY_CAP and CHAT_DAILY_CAP.
"""
import os

from .store import now

DEFAULTS = {"case": 10, "chat": 60}
NAMES = {"case": "new case", "chat": "chat message"}


class LimitError(Exception):
    def __init__(self, message: str):
        super().__init__(message)
        self.status, self.message = 429, message


def cap(kind: str) -> int:
    try:
        return int(os.environ.get(f"{kind.upper()}_DAILY_CAP", DEFAULTS[kind]))
    except ValueError:
        return DEFAULTS[kind]


def spend(store, lid: str, kind: str) -> int:
    """Count one use of `kind` today and return how many are left. Raises LimitError when none are."""
    day = now().strftime("%Y-%m-%d")
    learner = store.get_learner(lid)
    usage = learner.setdefault("usage", {})
    entry = usage.get(kind) or {}
    used = entry.get("n", 0) if entry.get("day") == day else 0
    if used >= cap(kind):
        raise LimitError(f"You have used today's {cap(kind)} {NAMES[kind]}s. They reset tomorrow.")
    usage[kind] = {"day": day, "n": used + 1}
    store.save_learner(lid, learner)
    return cap(kind) - used - 1
