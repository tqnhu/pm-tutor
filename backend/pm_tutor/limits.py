"""Daily limits on model-backed work: per learner, and one shared by all learners.

Per learner: writing new cases (mock interviews and pushback included), job ad reads and tutor chat, kept on the learner
record; the coach has its own counter (coach.py). Cases taken from the shared pool cost no model call and
are not counted. Model answers have their own cap. Caps come from CASE_DAILY_CAP,
CHAT_DAILY_CAP, COMPARE_DAILY_CAP, JOBAD_DAILY_CAP and REPORT_DAILY_CAP. PULL_DAILY_CAP bounds how many
pooled cases reports can pull in a day, across all learners.

Shared: every model call the web app makes is counted, and TOTAL_DAILY_CAP bounds the day. From 80% of it
nothing new starts; the rest is kept for finishing what was started. The check is made before an action, so
one already running finishes and can go slightly over. It counts calls, not money. The queued pool top-up
is counted and skipped from 80%. The daily pool fill job and the evals run outside the web app and are not counted.

Counts reset each UTC day.
"""
import logging
import os

from .store import now

DEFAULTS = {"case": 10, "chat": 60, "compare": 10, "jobad": 5, "report": 5, "pull": 10, "total": 500}
NAMES = {"case": "new case", "chat": "chat message", "compare": "model answer", "jobad": "job ad read", "report": "report"}
NEW_WORK_SHARE = 0.8

log = logging.getLogger("pm_tutor.limits")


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
        counted = " Mock interviews and pushback count too." if kind == "case" else ""
        raise LimitError(f"You have used today's {cap(kind)} {NAMES[kind]}s. They reset tomorrow.{counted}")
    usage[kind] = {"day": day, "n": used + 1}
    store.save_learner(lid, learner)
    return cap(kind) - used - 1


def _today() -> str:
    return now().strftime("%Y-%m-%d")


def _new_work_cap() -> int:
    return int(cap("total") * NEW_WORK_SHARE)


def total_state(store) -> str:
    """"ok", "new_paused" (only finishing) or "paused". A counter that cannot be read never blocks practice."""
    try:
        used = store.model_calls_on(_today())
    except Exception:
        log.exception("could not read the shared model call count")
        return "ok"
    if used >= cap("total"):
        return "paused"
    return "new_paused" if used >= _new_work_cap() else "ok"


def require_new(store, message: str) -> None:
    """For work that starts something: a new exercise, the tutor, the coach."""
    if total_state(store) != "ok":
        raise LimitError(message)


def require_any(store, message: str) -> None:
    """For finishing what was started: grading, or the next turn of a conversation."""
    if total_state(store) == "paused":
        raise LimitError(message)


def count_call(store) -> None:
    """Count one model call. Logs once as each threshold is reached, for a log-based alert."""
    try:
        n = store.count_model_call(_today())
    except Exception:
        log.exception("could not count a model call")
        return
    for level, at in (("80", _new_work_cap()), ("100", cap("total"))):
        if n == at:
            log.warning("model_limit level=%s calls=%s cap=%s", level, n, cap("total"))
