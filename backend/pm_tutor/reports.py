"""Learners report a bad case, unfair feedback or a weak model answer; the owner reads the reports here.

A report never changes a score or mastery. One report pulls a shared (pooled) case when the reason says it is
broken or offensive; pulling only marks it retired, so it can be put back. The server copies the content itself,
because History deletes older attempts. Only the reason and a short note come from the screen.

Read them with your own Google Cloud login:

    cd backend
    GOOGLE_CLOUD_PROJECT=... python -m pm_tutor.reports              # open reports (--all for every one)
    ... python -m pm_tutor.reports show ID                           # the case, key, note and answer
    ... python -m pm_tutor.reports keep ID                           # fine: back in the pool, not pulled again
    ... python -m pm_tutor.reports remove ID                         # bad: out of the pool for good
"""
import argparse
import hashlib
import json
import logging
import os

from .analytics import _hash
from .limits import cap, spend
from .skills import CHAT_TYPES
from .store import FirestoreStore, case_fingerprint, now

log = logging.getLogger("pm_tutor.reports")
MAX_NOTE = 500
REASONS = {
    "case": ("answer_key", "contradiction", "unsolvable", "gives_away", "offensive", "repeat", "other"),
    "feedback": ("too_low", "too_high", "misreads", "vague", "other"),
    "model_answer": ("weak", "contradicts", "wrong_differences", "other"),
    "conversation": ("bad_question", "offensive", "unfair", "other"),  # mock interview and pushback feedback
}
PULLING = ("answer_key", "contradiction", "unsolvable", "gives_away", "offensive")
NEEDS_GRADE = ("feedback", "model_answer", "conversation")
OUT_OF_POOL = ("pulled", "already_pulled")


class ReportError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _find(store, lid: str, scenario_id: str, grade_id: str) -> tuple[dict, str, str, dict | None]:
    """(scenario, its id, root id, grade or None). Only the learner's own work can be reported."""
    grade = store.get_grade(lid, grade_id) if grade_id else None
    if grade_id and grade is None:
        raise ReportError(404, "That answer is no longer kept.")
    sid = grade["scenario_id"] if grade else scenario_id
    sc = store.get_scenario(sid) if sid else None
    if sc is None or sc.get("learner_id") != lid:
        raise ReportError(404, "That case was not found.")
    return sc, sid, sc.get("root_scenario_id") or sid, grade


def _id(lid: str, target: str, root: str, grade_id: str) -> str:
    """One report per learner per thing: the case and its model answer across retakes, feedback per attempt."""
    ref = root if target in ("case", "model_answer") else grade_id
    return hashlib.sha256(f"{lid}|{target}|{ref}".encode()).hexdigest()[:20]


def _view(r: dict) -> dict:
    return {"reason": r["reason"], "note": r["note"], "pulled": r["pool_action"] in OUT_OF_POOL}


def reported(store, lid: str, scenario_id: str = "", grade_id: str = "") -> dict:
    """What this learner has already reported about this case or answer, by target."""
    _, _, root, _ = _find(store, lid, scenario_id, grade_id)
    out = {}
    for target in REASONS:
        if target in NEEDS_GRADE and target != "model_answer" and not grade_id:
            continue
        r = store.report_get(_id(lid, target, root, grade_id))
        if r:
            out[target] = _view(r)
    return out


def _snapshot(sc: dict, root_sc: dict, grade: dict | None, target: str, include_answer: bool) -> dict:
    """A copy of what is being reported. The learner's own words go in only for a feedback report they allowed."""
    snap = {"public": sc["public"], "private": sc["private"]}
    theirs = target in ("feedback", "conversation") and include_answer
    turns = list(sc.get("transcript") or [])
    if sc["type"] in CHAT_TYPES:  # q is the interviewer or stakeholder, a is the learner
        turns = [{"q": t["q"], **({"a": t["a"]} if theirs else {})} for t in turns]
        if sc.get("pending_question"):
            turns.append({"q": sc["pending_question"]})
    else:  # customer interview: q is the learner, a is the simulated customer
        turns = [{**({"q": t["q"]} if theirs else {}), "a": t["a"]} for t in turns]
    if turns:
        snap["transcript"] = turns
    if target == "model_answer":
        snap["model_answer"] = root_sc.get("model_answer", "")
        snap["differences"] = (grade or {}).get("comparison", {}).get("differences", [])
    elif grade and target != "case":
        snap["feedback"] = grade.get("feedback", "")
        snap["scores"] = [{k: v for k, v in s.items() if theirs or k != "quote"} for s in grade.get("scores", [])]
        if theirs and sc.get("answer"):
            snap["answer"] = sc["answer"]
    return snap


def _pull(store, sc: dict, pool_id: str) -> str:
    """Take a broken case out of the shared pool. Says what happened; never blocks the report."""
    entry = store.pool_get(pool_id)
    if entry is None:
        return "not_shared"  # a job-ad case, mock or pushback: never pooled
    if entry.get("retired"):
        return "already_pulled"
    if entry.get("reviewed"):
        return "kept"  # the owner looked and kept it
    if store.count_pull(now().strftime("%Y-%m-%d")) > cap("pull"):
        return "daily_cap"
    store.pool_retire(pool_id)
    return "pulled"


def report(store, lid: str, target: str, reason: str, note: str = "", scenario_id: str = "",
           grade_id: str = "", include_answer: bool = True) -> dict:
    if target not in REASONS or reason not in REASONS[target]:
        raise ReportError(422, "Pick a reason.")
    note = note.strip()
    if len(note) > MAX_NOTE:
        raise ReportError(422, f"Keep the note under {MAX_NOTE} characters.")
    if reason == "other" and not note:
        raise ReportError(422, "Say what is wrong.")
    if target in NEEDS_GRADE and not grade_id:
        raise ReportError(422, "That can be reported once it has been graded.")
    sc, sid, root, grade = _find(store, lid, scenario_id, grade_id)
    if reason == "answer_key" and grade is None:
        raise ReportError(422, "The answer key is shown once your answer is graded.")
    if target == "conversation" and sc["type"] not in CHAT_TYPES:
        raise ReportError(422, "Pick a reason.")
    rid = _id(lid, target, root, grade_id)
    existing = store.report_get(rid)
    if existing:
        return {**_view(existing), "already": True}
    spend(store, lid, "report")

    pool_id = sc.get("pool_id") or case_fingerprint(sc["public"])  # a case written on a pool miss has no pool_id
    entry = store.pool_get(pool_id)
    data = {
        "created_at": now(), "learner": _hash(lid), "target": target, "reason": reason, "note": note,
        "type": sc["type"], "difficulty": (entry or {}).get("difficulty", ""), "title": sc["public"].get("title", ""),
        "scenario_id": sid, "grade_id": grade_id, "pool_id": pool_id if entry else "",
        "personal": bool(sc["public"].get("for_job")), "status": "open", "pool_action": "none",
        "snapshot": _snapshot(sc, store.get_scenario(root) or sc, grade, target, include_answer),
    }
    if not store.report_create(rid, data):
        return {**_view(store.report_get(rid)), "already": True}
    action = "none"
    if target == "case" and reason in PULLING:
        try:
            action = _pull(store, sc, pool_id)
        except Exception:
            log.exception("could not pull case %s", pool_id)
            action = "failed"
        store.report_update(rid, pool_action=action)
    # the word content_report is what a log-based alert matches on; no note or answer goes to the log
    log.warning("content_report id=%s target=%s reason=%s pool=%s", rid, target, reason, action)
    try:
        store.add_event(lid, "reports", "report", {"target": target, "reason": reason})
    except Exception:
        log.warning("could not record the report event", exc_info=True)
    return {"reason": reason, "note": note, "pulled": action in OUT_OF_POOL, "already": False}


def decide(store, rid: str, keep: bool) -> str:
    """The owner's answer to a report. Returns what it did to the pool."""
    r = store.report_get(rid)
    if r is None:
        raise ReportError(404, f"No report {rid}.")
    done = "the case is not in the shared pool"
    if r["pool_id"] and store.pool_get(r["pool_id"]) is not None:
        if keep:
            store.pool_restore(r["pool_id"])
            done = "the case is in the pool, and reports will not pull it again"
        else:
            store.pool_retire(r["pool_id"])
            done = "the case is out of the pool"
    store.report_update(rid, status="kept" if keep else "removed")
    return done


def lines(rows: list[tuple[str, dict]]) -> str:
    out = []
    for rid, r in rows:
        flags = ("  PULLED" if r["pool_action"] == "pulled" else "") + ("  job ad" if r["personal"] else "")
        out.append(f"{rid}  {r['created_at']:%d %b}  {r['target']:<12}  {r['type']}/{r['difficulty'] or '-'}  {r['status']}{flags}")
        out.append(f"    {r['reason']}: {r['title']}")
        if r["note"]:
            out.append(f"    \"{r['note']}\"")
    return "\n".join(out)


def main(argv=None, store=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("action", nargs="?", default="list", choices=("list", "show", "keep", "remove"))
    ap.add_argument("id", nargs="?")
    ap.add_argument("--all", action="store_true", help="also list reports already kept or removed")
    args = ap.parse_args(argv)
    if args.action != "list" and not args.id:
        ap.error(f"{args.action} needs a report id")
    store = store or FirestoreStore(os.environ.get("GOOGLE_CLOUD_PROJECT"))
    try:
        if args.action == "list":
            rows = [(i, r) for i, r in store.report_list() if args.all or r["status"] == "open"]
            print(lines(rows) if rows else "No open reports.")
        elif args.action == "show":
            r = store.report_get(args.id)
            if r is None:
                raise ReportError(404, f"No report {args.id}.")
            print(json.dumps(r, indent=2, default=str, ensure_ascii=False))
        else:
            print(decide(store, args.id, args.action == "keep"))
    except ReportError as e:
        raise SystemExit(e.message)


if __name__ == "__main__":
    main()
