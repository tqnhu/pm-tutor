"""The practice flow without the chat loop: a structured case out, a structured grade back.

The web Practice screen needs data it can lay out (items, notes, scores), not a chat reply,
so this module runs the same tools in a fixed order: pick, write, verify, then grade and
apply. The model still writes the case and does the grading; code decides the order and
the mastery update."""
import logging
from contextlib import contextmanager

from . import experiment, work
from .jobad import note_for
from .limits import LimitError, require_new, spend
from .llm import ask_json
from .skills import CHAT_TYPES, COMPANY_STYLES, MAX_MOCK_ANSWERS, MAX_PUSHBACK_REPLIES, MOCK_KINDS, RUBRICS, SKILLS, review_days
from .store import now
from .variety import norm_title, note as variety_note, seed_of, variety_for
from .tasks import request_top_up
from .tools import MOVED_ON, ToolError, Tools, job_of

MAX_ANSWER_CHARS = 4000
POOLED_KINDS = ("prioritization", "interview", "strategy", "prd", "critique", "metrics", "experiment")  # kinds served from the pool of verified cases
# Mock interviews and pushback are not pooled: a mock is written for the learner's goal role.
POOL_VERSION = 4  # bump when the case prompt changes, so old pooled cases can be told apart
log = logging.getLogger(__name__)
ITEMS = 6
GRADING_SECONDS = 300  # how long one grading request may hold its claim before a retry may take over

CASE_SYSTEM = (
    "You write one prioritization case for a product manager learning on the job. Use the business "
    "described below if one is given. Realistic, solvable from the evidence shown. Give exactly {n} candidate items with short "
    "ids (a to f), each with a one-line name and a detail of two or three sentences containing "
    "concrete evidence (customers affected, revenue, effort, deadlines). One or two items must "
    "be tempting but weaker, in a way a careful reader can see from the evidence (for example a "
    "large request with little revenue behind it, or a high cost for a small gain). Pick a fresh "
    "decoy each time: do not default to dark mode, a CEO's relative or a junior developer's weekend "
    "prototype. Vary the company, product and constraint (weeks, points, budget, headcount). The title names the product or company, as in 'Reminders at Fieldly', and never uses the words squeeze, crunch or Q3. The "
    "context states the situation and the capacity limit only. It must not name which kind of "
    "outcome leadership cares about (revenue, retention, enterprise deals), because that points at "
    "the answer. The private answer key lists the best three item ids in order and a short "
    "rationale. Do not hint at the answer in the public part. Difficulty: {difficulty}. Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "context": str, "items": [{{"id": str, "name": str, "detail": str}}], '
    '"answer_key": {{"top3": [str], "rationale": str}}}}'
)

INTERVIEW_SYSTEM = (
    "You write one customer-discovery interview case for a product manager learning on the job. "
    "Use the business described below if one is given. The learner will interview a customer persona and then name the customer's underlying "
    "problem. The customer's stated request must differ from the underlying problem, and the "
    "underlying problem must be supported by specific past events in the persona facts (dates, "
    "numbers, what happened next), so a learner who asks about past behavior can find it. The public "
    "part must not reveal the underlying problem. Difficulty: {difficulty}. Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "situation": str, "persona_intro": str, "persona_facts": str, '
    '"stated_request": str, "underlying_problem": str}}'
)
STRATEGY_SYSTEM = (
    "You write one product-strategy case for a product manager learning on the job. A realistic company, a market "
    "move (the move is named below if one is given) and concrete numbers. The numbers "
    "must reconcile: if you give ARR, customer counts, conversion and price, multiply them out and make "
    "sure they agree before you write the case. The learner writes a "
    "short recommendation, so the case must have enough facts to reason from but no single right answer. "
    "'question' asks what to do. 'strong_points' (3 to 5) are the things a strong answer contains, 'pitfalls' (2 to 4) "
    "are common weak answers. Do not hint at the recommendation in the public part. Difficulty: {difficulty}. "
    "Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "context": str, "question": str, "strong_points": [str], "pitfalls": [str]}}'
)
PRD_SYSTEM = (
    "You write one 'write a PRD' exercise for a product manager learning on the job. The learner receives a vague "
    "feature request from a colleague plus a few known facts, and must write a one-page PRD: problem, goal and "
    "success measure, non-goals, proposed solution. 'request' is the colleague's message in their own words and "
    "names a solution, not a problem. 'context' lists what is known (and a little of what is not). 'strong_points' "
    "(3 to 5) say what a strong PRD for this case contains, 'pitfalls' (2 to 4) are traps in the request. "
    "Difficulty: {difficulty}. Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "request": str, "context": str, "strong_points": [str], "pitfalls": [str]}}'
)
CRITIQUE_SYSTEM = (
    "You write one 'spot the flaw' exercise for a product manager learning on the job. Write a short piece of "
    "flawed product material (the type is named below if one is given; otherwise a roadmap, a survey, a metrics "
    "summary or a launch plan) of 80 to 160 words, with 3 to 5 real flaws that would lead to a wrong decision, plus at most one harmless "
    "oddity. The flaws must be discoverable from the text itself. 'intro' is one or two sentences of setting. "
    "'artifact' is the material itself. 'flaws' lists each flaw and why it matters. Do not label the flaws in the "
    "public part. Difficulty: {difficulty}. Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "intro": str, "artifact": str, "flaws": [{{"flaw": str, "why": str}}], "fix_ideas": [str]}}'
)
METRICS_SYSTEM = (
    "You write one 'metrics and success cases' exercise for a product manager learning on the job. A realistic product "
    "and one change that is about to ship. The learner picks one primary metric, one guardrail metric and says what "
    "result would prove them wrong. 'context' describes the product and gives a few current numbers to use as baselines. "
    "'change' says what is shipping and why the team believes in it. The case must have a tempting vanity metric and a "
    "real way the change could do harm. 'strong_points' (3 to 5) say what a strong answer to this case contains, "
    "'pitfalls' (2 to 4) are tempting weak choices. Do not name the right metric or the risk in the public part. "
    "Difficulty: {difficulty}. Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "context": str, "change": str, "strong_points": [str], "pitfalls": [str]}}'
)
PUSHBACK_SYSTEM = (
    "You write one stakeholder-pushback exercise for a product manager learning on the job. A stakeholder (sales, "
    "engineering, support, an executive) objects to a decision the learner made. 'situation' is one or two sentences "
    "on what was decided. 'opening_message' is the stakeholder's first objection, in their own voice, at most three "
    "sentences. 'private' is for the stakeholder only: the real concern behind the objection, one fact they will share "
    "if asked, and what would persuade them. Difficulty: {difficulty}.\n"
    'JSON: {{"title": str, "stakeholder_name": str, "stakeholder_role": str, "situation": str, '
    '"opening_message": str, "private": str}}'
)
KINDS = {"prioritization": "prioritization", "interview": "interview", "strategy": "strategy", "prd": "prd",
         "critique": "critique", "metrics": "metrics", "experiment": "experiment"}


class PracticeError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


def _name(skill: str) -> str:
    n = SKILLS[skill].split(": ", 1)[1]
    return n[:1].upper() + n[1:]


def _clean_case(raw: dict) -> tuple[dict, dict]:
    items = raw.get("items")
    key = raw.get("answer_key") or {}
    if not isinstance(items, list) or len(items) != ITEMS:
        raise ValueError(f"need exactly {ITEMS} items")
    public_items, ids = [], []
    for it in items:
        if not isinstance(it, dict) or not all(str(it.get(f, "")).strip() for f in ("id", "name", "detail")):
            raise ValueError("every item needs id, name and detail")
        ids.append(str(it["id"]))
        public_items.append({"id": str(it["id"]), "name": str(it["name"]).strip(), "detail": str(it["detail"]).strip()})
    top3 = [str(x) for x in key.get("top3", [])]
    if len(set(ids)) != ITEMS or len(top3) != 3 or len(set(top3)) != 3 or not set(top3) <= set(ids):
        raise ValueError("ids must be unique and top3 must be three of them")
    if not str(raw.get("title", "")).strip() or not str(raw.get("context", "")).strip():
        raise ValueError("title and context are required")
    public = {"title": str(raw["title"]).strip(), "context": str(raw["context"]).strip(), "items": public_items}
    return public, {"top3": top3, "rationale": str(key.get("rationale", ""))}


def _clean_interview(raw: dict) -> tuple[dict, dict]:
    need = ("title", "situation", "persona_intro", "persona_facts", "stated_request", "underlying_problem")
    if not all(str(raw.get(f, "")).strip() for f in need):
        raise ValueError("every field is required: " + ", ".join(need))
    public = {f: str(raw[f]).strip() for f in ("title", "situation", "persona_intro")}
    private = {f: str(raw[f]).strip() for f in ("persona_facts", "stated_request", "underlying_problem")}
    return public, private


def _clean_text_case(public_fields: tuple, lists: tuple):
    """A cleaner for cases that are a text brief plus private lists of points."""
    def clean(raw: dict) -> tuple[dict, dict]:
        if not all(str(raw.get(f, "")).strip() for f in public_fields):
            raise ValueError("every field is required: " + ", ".join(public_fields))
        private = {}
        for f in lists:
            v = raw.get(f)
            if not isinstance(v, list) or not v or not all(str(x).strip() if not isinstance(x, dict) else all(str(y).strip() for y in x.values()) for x in v):
                raise ValueError(f"{f} must be a non-empty list")
            private[f] = v
        return {f: str(raw[f]).strip() for f in public_fields}, private
    return clean


_CASES = {
    "prioritization": (None, _clean_case),
    "interview": (None, _clean_interview),
    "strategy": (STRATEGY_SYSTEM, _clean_text_case(("title", "context", "question"), ("strong_points", "pitfalls"))),
    "prd": (PRD_SYSTEM, _clean_text_case(("title", "request", "context"), ("strong_points", "pitfalls"))),
    "critique": (CRITIQUE_SYSTEM, _clean_text_case(("title", "intro", "artifact"), ("flaws", "fix_ideas"))),
    "metrics": (METRICS_SYSTEM, _clean_text_case(("title", "context", "change"), ("strong_points", "pitfalls"))),
}


def new_case(tools: Tools, llm, kind: str = "prioritization", queue=None, personal=False, ready=False) -> dict:
    """Pick an activity and return a verified case, taken from the pool when one is free for this
    learner and otherwise written by the model. Only the public part is returned.

    `personal` writes one around the learner's job ad; it is never shared through the pool.
    `ready` takes only from the pool, so choosing it never starts a model call."""
    try:
        if kind not in KINDS:
            raise PracticeError(422, f"kind must be one of {list(KINDS)}")
        act = tools._t_pick_next_activity(focus_type=kind)
    except ToolError as e:
        raise PracticeError(409, str(e))
    job = job_of(tools.store.get_learner(tools.learner_id)) if personal else None
    if personal and not job:
        raise PracticeError(409, "Add a job ad in Interview prep first.")
    out = _from_pool(tools, act, kind) if kind in POOLED_KINDS and not personal else None
    if ready and not personal and not out:
        raise PracticeError(404, f"No ready-made {KINDS[kind]} case is left for you.")
    if personal:
        try:
            require_new(tools.store, "Writing new cases is paused until midnight UTC. A ready-made case still opens.")
            spend(tools.store, tools.learner_id, "case")
        except LimitError as e:
            raise PracticeError(e.status, e.message)
        out = write_case(tools, llm, kind, act, job)
    elif not out:
        try:
            require_new(tools.store, f"New cases are paused until midnight UTC, and there is no ready-made {KINDS[kind]} case "
                                     "left for you. Try another type, or review a past case.")
            spend(tools.store, tools.learner_id, "case")     # only a model-written case counts
        except LimitError as e:
            raise PracticeError(e.status, e.message)
        if kind in POOLED_KINDS:  # counted in the logs: the learner waits for this one
            log.warning("pool miss kind=%s difficulty=%s", kind, act["difficulty"])
        out = write_case(tools, llm, kind, act, variety=variety_for(tools.store, kind) if kind in POOLED_KINDS else None)
        if kind in POOLED_KINDS:
            add_to_pool(tools, out["scenario_id"], act, seen_by=tools.learner_id, seed=out.get("seed"))
    if queue and kind in POOLED_KINDS and not personal:
        request_top_up(queue, tools.store, tools.learner_id, act["type"], act["difficulty"])
    out.pop("seed", None)  # for the pool only; never sent to the learner
    out["version"] = work.start(tools.store, tools.learner_id, out["scenario_id"], out)
    return out


def _from_pool(tools: Tools, act: dict, kind: str):
    """Copy a pooled case into a scenario owned by this learner. A pool problem never blocks practice."""
    try:
        case = tools.store.pool_take(tools.learner_id, act["type"], act["difficulty"])
        if not case:
            return None
        sid = tools.store.create_scenario({
            "type": case["type"], "skills": list(case["skills"]), "public": case["public"],
            "private": case["private"], "verified": True, "verifier_notes": case.get("verifier_notes", ""),
            "learner_id": tools.learner_id, "created_at": now(), "transcript": [], "pool_id": case["id"]})
        return {"scenario_id": sid, "type": kind, "focus_skill": act["focus_skill"],
                "difficulty": act["difficulty"], "public": case["public"]}
    except Exception:
        log.exception("case pool read failed; writing a new case instead")
        return None


def _title_taken(store, kind: str, public: dict) -> bool:
    """True when a pooled case of this kind already has this title. A store problem lets the case through."""
    try:
        mine = norm_title((public or {}).get("title"))
        return bool(mine) and mine in {norm_title(t) for t in store.pool_titles(kind, limit=500, include_retired=True)}
    except Exception:
        return False


def add_to_pool(tools: Tools, scenario_id: str, act: dict, seen_by=None, seed=None):
    """Share a case that has passed verification. Returns the pool id, or None if it was a duplicate or failed."""
    try:
        sc = tools.store.get_scenario(scenario_id)
        if not sc or not sc.get("verified"):
            return None
        if _title_taken(tools.store, sc["type"], sc["public"]):
            return None
        return tools.store.pool_add({
            "type": sc["type"], "difficulty": act["difficulty"], "skills": list(sc["skills"]),
            "public": sc["public"], "private": sc["private"], "verifier_notes": sc.get("verifier_notes", ""),
            "version": POOL_VERSION, **({"seed": seed} if seed else {})}, seen_by=seen_by)
    except Exception:
        log.exception("case pool write failed")
        return None


def write_case(tools: Tools, llm, kind: str, act: dict, job: dict | None = None, variety: dict | None = None) -> dict:
    """Have the model write the case for this activity and verify it. Two attempts, then a 502."""
    skills = [SKILLS[s].split(": ", 1)[1] for s in act["target_skills"]]
    fmt = dict(difficulty=act["difficulty"], skills="; ".join(skills))
    if kind == "experiment":  # code draws the numbers and the answer; the model only names things
        data = experiment.make_data(act["difficulty"])
        template, clean = experiment.SYSTEM, lambda raw: experiment.assemble(data, raw)
        fmt.update(experiment.prompt_values(data))
    else:
        template, clean = _CASES[kind]  # type: ignore[assignment]
    system = (CASE_SYSTEM.format(n=ITEMS, **fmt) if kind == "prioritization"
              else INTERVIEW_SYSTEM.format(**fmt) if kind == "interview" else template.format(**fmt))
    system += note_for(job) + variety_note(variety, kind)
    notes = ""
    for _ in range(2):
        prompt = "Write the case." + (f" Your previous case failed review: {notes}. Fix that." if notes else "")
        try:
            raw = ask_json(llm, system, prompt, max_tokens=2500)
            used = raw.get("setting_used") if isinstance(raw, dict) else None
            public, private = clean(raw)
            if job:
                public = {**public, "for_job": True}
            made = tools.call("create_scenario", {"type": act["type"], "skills": act["target_skills"],
                                                  "public": public, "private": private})
            if "error" in made:
                raise ValueError(made["error"])
        except ValueError as e:
            notes = str(e)
            continue
        verdict = tools.call("verify_scenario", {"scenario_id": made["scenario_id"]})
        if verdict.get("verified"):
            return {"scenario_id": made["scenario_id"], "type": kind, "focus_skill": act["focus_skill"],
                    "difficulty": act["difficulty"], "public": public, "seed": seed_of(variety, used)}
        notes = verdict.get("notes") or verdict.get("error") or "not verified"
    raise PracticeError(502, "Could not write a sound case just now. Try again in a moment.")


# ---- Retakes -------------------------------------------------------------------------------------------
# A retake is a copy of a graded case. It is graded like any other attempt but never touches mastery or review
# dates: only a fresh case counts. Every attempt is logged on the first scenario (the "root") as a few scores. The
# first attempt and the latest KEEP_LATEST keep their grade, feedback and quotes; older ones keep only the scores.
log = logging.getLogger(__name__)
MAX_ATTEMPTS = 25
KEEP_LATEST = 3


def _scores_map(scores) -> dict:
    return {s["skill"]: int(s["score"]) for s in scores}


def _avg(m: dict) -> float:
    return round(sum(m.values()) / len(m), 2) if m else 0.0


def _entry(no: int, gid: str, sid: str, scores) -> dict:
    m = _scores_map(scores)
    return {"no": no, "grade_id": gid, "scenario_id": sid, "at": now().isoformat(), "scores": m, "avg": _avg(m),
            "detail": True, "purged": False}


def _prune(store, lid: str, root_id: str) -> None:
    """Keep full detail for attempt 1 and the latest KEEP_LATEST. Older attempts are first marked as summary-only,
    then their grade and cloned case are deleted. The marks come first, so a failed delete is retried next time."""
    def mark(sc):
        attempts = sc.get("attempts") or []
        cut = len(attempts) - KEEP_LATEST
        for a in attempts:
            if 1 < a["no"] <= cut:
                a["detail"] = False
        return {"attempts": attempts}

    purged = set()
    for a in store.change_scenario(root_id, mark)["attempts"]:
        if not a.get("detail", True) and not a.get("purged"):
            try:
                store.delete_grade(lid, a["grade_id"])
                if a["scenario_id"] != root_id:
                    store.delete_scenario(a["scenario_id"])
                purged.add(a["no"])
            except Exception:
                log.warning("could not prune attempt %s of case %s", a["no"], root_id, exc_info=True)
    if purged:
        store.change_scenario(root_id, lambda sc: {"attempts": [
            {**a, "purged": True} if a["no"] in purged else a for a in sc["attempts"]]})


def retake(tools: Tools, store, lid: str, grade_id: str) -> dict:
    """Copy a graded case into a fresh, ungraded one. No model call: the case was verified the first time."""
    grade = store.get_grade(lid, grade_id)
    sc = store.get_scenario(grade["scenario_id"]) if grade else None
    if sc is None or sc.get("learner_id") != lid:
        raise PracticeError(404, "That case was not found.")
    if sc["type"] not in KINDS:
        raise PracticeError(422, "Mock interviews and stakeholder pushback cannot be retaken yet.")
    root_id = sc.get("root_scenario_id") or grade["scenario_id"]
    root = store.get_scenario(root_id)
    if root is None:
        raise PracticeError(404, "That case was not found.")
    attempts = root.get("attempts")
    if not attempts:  # graded before retakes existed: its one grade is attempt 1
        attempts = [_entry(1, grade_id, root_id, grade["scores"])]
        attempts[0]["at"] = (grade.get("created_at") or now()).isoformat()
        first = attempts
        attempts = store.change_scenario(root_id, lambda cur: {"attempts": cur.get("attempts") or first})["attempts"]
    if len(attempts) >= MAX_ATTEMPTS:
        raise PracticeError(409, f"You have retaken this case {MAX_ATTEMPTS - 1} times. Try a new case to keep learning.")
    info = {"of": grade_id, "attempt_no": len(attempts) + 1, "title": sc["public"].get("title", "")}
    return _copy_case(store, lid, sc, root_id, {"retake_of": grade_id}, "retake", info)


def revise(tools: Tools, store, lid: str, scenario_id: str) -> dict:
    """Reopen a graded written answer for editing. Like a retake it is a copy that never moves mastery, but the
    learner starts from their own text, so it is also left out of the skill summary and biggest gains."""
    sc = store.get_scenario(scenario_id)
    if sc is None or sc.get("learner_id") != lid or not sc.get("graded"):
        raise PracticeError(404, "That case was not found.")
    if sc["type"] not in KINDS or sc["type"] == "interview":
        raise PracticeError(422, "Only written answers can be revised.")
    root_id = sc.get("root_scenario_id") or scenario_id
    attempts = (store.get_scenario(root_id) or {}).get("attempts") or []
    entry = next((a for a in attempts if a["scenario_id"] == scenario_id), None)
    grade = store.get_grade(lid, entry["grade_id"]) if entry else None
    if grade is None:
        raise PracticeError(404, "That answer is no longer kept.")
    if len(attempts) >= MAX_ATTEMPTS:
        raise PracticeError(409, f"You have tried this case {MAX_ATTEMPTS} times. Try a new case to keep learning.")
    # what the grader said, kept with the case so it is there while editing, on any device
    tips = [{"skill": s["skill"], "name": _name(s["skill"]), "score": s["score"], "reason": s["reason"]} for s in grade["scores"]]
    return _copy_case(store, lid, sc, root_id, {"revision_of": scenario_id}, "revision", {"tips": tips})


def _copy_case(store, lid: str, sc: dict, root_id: str, links: dict, mode: str, info: dict) -> dict:
    """Copy a graded case into a fresh, ungraded one that becomes the case in progress of its type."""
    drop = {"graded", "answer", "coach_asks", "attempts", "pending_question", "retake_of", "revision_of", "model_answer", "coach"}
    clone = {k: v for k, v in sc.items() if k not in drop}
    clone.update(links, transcript=[], root_scenario_id=root_id, learner_id=lid, created_at=now(), verified=True)
    sid = store.create_scenario(clone)
    out = {"scenario_id": sid, "type": sc["type"], "focus_skill": sc["skills"][0], "difficulty": mode,
           "public": sc["public"], mode: info}
    out["version"] = work.start(store, lid, sid, out)
    return out


def _owned(store, lid, scenario_id, kind=None) -> dict:
    sc = store.get_scenario(scenario_id)
    if sc is None or sc.get("learner_id") != lid:
        raise PracticeError(404, "That case was not found.")
    if sc.get("graded"):
        raise PracticeError(409, "That case was already submitted.")
    if kind and sc["type"] not in ((kind,) if isinstance(kind, str) else kind):
        raise PracticeError(422, "That is not the right kind of case for this step.")
    return sc


def ask(tools: Tools, store, lid: str, scenario_id: str, question: str) -> dict:
    """One question to the simulated customer. The persona sees its private facts; the learner never does."""
    question = question.strip()
    if not question:
        raise PracticeError(422, "Write a question first.")
    if len(question) > 500:
        raise PracticeError(422, "Keep each question under 500 characters.")
    _owned(store, lid, scenario_id, "interview")
    out = tools.call("persona_reply", {"scenario_id": scenario_id, "question": question})
    if "error" in out:
        raise PracticeError(409 if "over" in out["error"] or out["error"] == MOVED_ON else 502, out["error"])
    return out


@contextmanager
def _grading(store, lid: str, scenario_id: str, kind=None):
    """Let one request at a time grade a case, so a double submit cannot count twice. Yields the case as it is
    once claimed: it may have been graded since the request first looked. A failed grade frees the case."""
    key = f"grade-{scenario_id}"
    token = store.claim(lid, key, GRADING_SECONDS)
    if not token:
        raise PracticeError(409, "That case is already being graded. Give it a moment, then check History.")
    try:
        yield _owned(store, lid, scenario_id, kind)
    finally:
        store.release(lid, key, token)


def submit(tools: Tools, store, lid: str, scenario_id: str, answer: str) -> dict:
    """Grade the answer, apply it to the learner model and return scores with mastery before and after."""
    answer = answer.strip()
    if not answer:
        raise PracticeError(422, "Write your answer first.")
    if len(answer) > MAX_ANSWER_CHARS:
        raise PracticeError(422, f"Keep the answer under {MAX_ANSWER_CHARS} characters.")
    sc = _owned(store, lid, scenario_id)
    if sc["type"] in CHAT_TYPES:
        raise PracticeError(422, "That case is a conversation. Use its own steps to finish it.")
    if sc["type"] == "interview" and not sc["transcript"]:
        raise PracticeError(422, "Ask the customer at least one question first.")
    if sc["type"] == "experiment" and experiment.decision_in(answer) is None:
        raise PracticeError(422, "Pick a decision first: ship it, do not ship, or cannot tell yet.")
    with _grading(store, lid, scenario_id) as sc:
        return _grade(tools, store, lid, scenario_id, sc, answer)


def _grade(tools: Tools, store, lid: str, scenario_id: str, sc: dict, answer: str) -> dict:
    root_id = sc.get("root_scenario_id")
    attempts = (store.get_scenario(root_id or scenario_id) or {}).get("attempts") or []
    if root_id and len(attempts) >= MAX_ATTEMPTS:
        raise PracticeError(409, f"You have retaken this case {MAX_ATTEMPTS - 1} times. Try a new case to keep learning.")
    learner = store.get_learner(lid)
    before = {k: round(v["mastery"] * 100) for k, v in learner["skills"].items()}
    first = {k: v.get("evidence_count", 0) == 0 for k, v in learner["skills"].items()}  # no graded answer yet: the 30% is only a starting guess
    graded = tools.call("grade_answer", {"scenario_id": scenario_id, "learner_answer": answer})
    if "error" in graded:
        raise PracticeError(502, "Grading did not pass its checks. Your answer is kept, so try submitting again.")
    if root_id:  # a retake never moves mastery or review dates
        store.update_grade(lid, graded["grade_id"], applied=True, counts_for_mastery=False, root_scenario_id=root_id)
        applied = {"mastery": {k: v["mastery"] for k, v in learner["skills"].items()},
                   "next_review_in_days": {k: review_days(v["mastery"]) for k, v in learner["skills"].items()}}
    else:
        applied = tools.call("update_learner_state", {"grade_id": graded["grade_id"]})
        if "error" in applied:
            raise PracticeError(500, applied["error"])
    store.update_scenario(scenario_id, graded=True, answer=answer)
    work.clear(store, lid, scenario_id, work.slot_of(sc))
    revised = sc.get("revision_of")

    def add(cur):  # numbered from the list as it is now: another copy of this case may have been graded meanwhile
        kept = cur.get("attempts") or []
        new = _entry(len(kept) + 1, graded["grade_id"], scenario_id, graded["scores"])
        if revised:
            new["revision"] = True
        return {"attempts": [*kept, new]}

    *attempts, entry = store.change_scenario(root_id or scenario_id, add)["attempts"]
    if root_id:
        _prune(store, lid, root_id)
    key = sc["private"]
    if sc["type"] == "interview":
        answer_key = {"underlying_problem": key["underlying_problem"], "stated_request": key.get("stated_request", "")}
    elif sc["type"] == "prioritization":
        answer_key = {"top3": key["top3"], "rationale": key.get("rationale", "")}
    else:  # strategy, prd, critique, metrics, experiment: the private lists, shown once the answer is graded
        answer_key = dict(key)
    out = {
        "grade_id": graded["grade_id"],
        "type": sc["type"],
        "feedback": graded["feedback"],
        "scores": [{"skill": s["skill"], "name": _name(s["skill"]),
                    "score": s["score"], "quote": s["quote"], "reason": s["reason"],
                    "before": before[s["skill"]], "first": first[s["skill"]], "after": round(applied["mastery"][s["skill"]] * 100),
                    "next_review_in_days": applied["next_review_in_days"][s["skill"]]}
                   for s in graded["scores"]],
        "answer_key": answer_key,
        "coach_asks": sc.get("coach_asks", 0),
    }
    if revised:
        out["revision"] = {"before": next((a["scores"] for a in attempts if a["scenario_id"] == revised), {})}
    elif root_id:
        tries = [a for a in attempts if not a.get("revision")]
        out["retake"] = {"attempt_no": entry["no"], "first": tries[0]["scores"] if tries else {},
                         "previous": tries[-1]["scores"] if tries else {}}
    return out


MOCK_SYSTEM = (
    "You write one mock product-management job interview for a learner. Kind: {kind}. Role: {role}. "
    "Level: {level}. Company style: {style}. Difficulty: {difficulty}. The interviewer asks {n} questions in total; you write only the opening "
    "question, which must be answerable from the learner's own experience or reasoning, with no hidden "
    "information. 'setting' is one or two sentences describing the company and who is interviewing. "
    "The company is invented and fits the company style, and so do the question and what counts as a strong answer. "
    "'private' is for the interviewer only: concrete things a strong answer would contain, and three "
    "follow-up ideas that probe deeper or challenge the answer.\n"
    'JSON: {{"setting": str, "opening_question": str, "private": str}}'
)


def new_mock(tools: Tools, llm, kind: str) -> dict:
    """Start a mock interview for the learner's goal role. Returns the opening question only."""
    if kind not in MOCK_KINDS:
        raise PracticeError(422, f"kind must be one of {list(MOCK_KINDS)}")
    require_new(tools.store, "New mock interviews are paused until midnight UTC.")
    spend(tools.store, tools.learner_id, "case")
    learner = tools.store.get_learner(tools.learner_id)
    goal = learner.get("goal") or {}
    role = (goal.get("role") or "Product manager").strip()
    level = (goal.get("level") or "").strip()
    style = (goal.get("company_style") or "").strip()[:80]
    job = job_of(learner)
    mastery = min(learner["skills"][k]["mastery"] for k in RUBRICS["mock_interview"])
    difficulty = "easy" if mastery < 0.4 else "medium" if mastery < 0.7 else "hard"
    notes = ""
    for _ in range(2):
        prompt = "Write the interview." + (f" Your previous attempt failed review: {notes}. Fix that." if notes else "")
        try:
            raw = ask_json(llm, MOCK_SYSTEM.format(kind=kind, role=role, level=level or "not stated",
                                                  style=COMPANY_STYLES.get(style, style) or "not stated",
                                                  difficulty=difficulty, n=MAX_MOCK_ANSWERS) + note_for(job),
                           prompt, max_tokens=1500)
            if not all(str(raw.get(f, "")).strip() for f in ("setting", "opening_question", "private")):
                raise ValueError("setting, opening_question and private are all required")
            public = {"kind": kind, "role": role, "level": level, "setting": str(raw["setting"]).strip(),
                      "opening_question": str(raw["opening_question"]).strip()}
            if style:
                public["company_style"] = style
            if job:
                public["for_job"] = True
            made = tools.call("create_scenario", {"type": "mock_interview", "skills": list(RUBRICS["mock_interview"]),
                                                  "public": public, "private": {"notes": str(raw["private"]).strip()}})
            if "error" in made:
                raise ValueError(made["error"])
        except ValueError as e:
            notes = str(e)
            continue
        verdict = tools.call("verify_scenario", {"scenario_id": made["scenario_id"]})
        if verdict.get("verified"):
            return {"scenario_id": made["scenario_id"], "public": public, "answers_left": MAX_MOCK_ANSWERS,
                    "version": work.start(tools.store, tools.learner_id, made["scenario_id"])}
        notes = verdict.get("notes") or verdict.get("error") or "not verified"
    raise PracticeError(502, "Could not write a sound interview just now. Try again in a moment.")


def mock_answer(tools: Tools, store, lid: str, scenario_id: str, answer: str, turn: int | None = None) -> dict:
    """`turn` is how many replies the device had seen. If another device has sent one since, refuse, so an
    answer is never filed under a question its writer did not see."""
    answer = answer.strip()
    if not answer:
        raise PracticeError(422, "Write your answer first.")
    if len(answer) > MAX_ANSWER_CHARS:
        raise PracticeError(422, f"Keep the answer under {MAX_ANSWER_CHARS} characters.")
    sc = _owned(store, lid, scenario_id, CHAT_TYPES)
    if turn is not None and turn != len(sc["transcript"]):
        raise PracticeError(409, "This conversation moved on on another device.")
    out = tools.call("interviewer_reply", {"scenario_id": scenario_id, "answer": answer})
    if "error" in out:
        raise PracticeError(409 if "over" in out["error"] or out["error"] == MOVED_ON else 502, out["error"])
    return out


def mock_finish(tools: Tools, store, lid: str, scenario_id: str) -> dict:
    """Grade the whole interview, apply it to the learner model, and return scores plus the transcript."""
    _owned(store, lid, scenario_id, CHAT_TYPES)
    with _grading(store, lid, scenario_id, CHAT_TYPES) as sc:
        return _grade_mock(tools, store, lid, scenario_id, sc)


def _grade_mock(tools: Tools, store, lid: str, scenario_id: str, sc: dict) -> dict:
    need = MAX_PUSHBACK_REPLIES if sc["type"] == "pushback" else MAX_MOCK_ANSWERS
    if len(sc["transcript"]) < need:
        raise PracticeError(409, f"Answer all {need} messages first.")
    before = {k: round(v["mastery"] * 100) for k, v in store.get_learner(lid)["skills"].items()}
    first = {k: v.get("evidence_count", 0) == 0 for k, v in store.get_learner(lid)["skills"].items()}
    graded = tools.call("grade_answer", {"scenario_id": scenario_id, "learner_answer": ""})
    if "error" in graded:
        raise PracticeError(502, "Grading did not pass its checks. Your answers are kept, so try again.")
    applied = tools.call("update_learner_state", {"grade_id": graded["grade_id"]})
    if "error" in applied:
        raise PracticeError(500, applied["error"])
    store.update_scenario(scenario_id, graded=True)
    work.clear(store, lid, scenario_id, work.slot_of(sc))
    return {
        "grade_id": graded["grade_id"],
        "type": sc["type"], "kind": sc["public"]["kind"], "feedback": graded["feedback"],
        "transcript": [{"q": e["q"], "a": e["a"]} for e in sc["transcript"]],
        "scores": [{"skill": s["skill"], "name": _name(s["skill"]), "score": s["score"],
                    "quote": s["quote"], "reason": s["reason"], "before": before[s["skill"]], "first": first[s["skill"]],
                    "after": round(applied["mastery"][s["skill"]] * 100),
                    "next_review_in_days": applied["next_review_in_days"][s["skill"]]}
                   for s in graded["scores"]],
    }


def new_pushback(tools: Tools, llm, personal=False) -> dict:
    """Start a stakeholder-pushback exercise. Returns the stakeholder's opening message only."""
    job = job_of(tools.store.get_learner(tools.learner_id)) if personal else None
    if personal and not job:
        raise PracticeError(409, "Add a job ad in Interview prep first.")
    require_new(tools.store, "New pushback exercises are paused until midnight UTC.")
    spend(tools.store, tools.learner_id, "case")
    mastery = min(tools.store.get_learner(tools.learner_id)["skills"][k]["mastery"] for k in RUBRICS["pushback"])
    difficulty = "easy" if mastery < 0.4 else "medium" if mastery < 0.7 else "hard"
    need = ("title", "stakeholder_name", "stakeholder_role", "situation", "opening_message", "private")
    notes = ""
    for _ in range(2):
        prompt = "Write the exercise." + (f" Your previous attempt failed review: {notes}. Fix that." if notes else "")
        try:
            raw = ask_json(llm, PUSHBACK_SYSTEM.format(difficulty=difficulty) + note_for(job), prompt, max_tokens=1500)
            if not all(str(raw.get(f, "")).strip() for f in need):
                raise ValueError("every field is required: " + ", ".join(need))
            public: dict = {f: str(raw[f]).strip() for f in need if f != "private"}
            public["kind"] = "pushback"
            if job:
                public["for_job"] = True
            made = tools.call("create_scenario", {"type": "pushback", "skills": list(RUBRICS["pushback"]),
                                                  "public": public, "private": {"notes": str(raw["private"]).strip()}})
            if "error" in made:
                raise ValueError(made["error"])
        except ValueError as e:
            notes = str(e)
            continue
        verdict = tools.call("verify_scenario", {"scenario_id": made["scenario_id"]})
        if verdict.get("verified"):
            return {"scenario_id": made["scenario_id"], "public": public, "answers_left": MAX_PUSHBACK_REPLIES,
                    "version": work.start(tools.store, tools.learner_id, made["scenario_id"])}
        notes = verdict.get("notes") or verdict.get("error") or "not verified"
    raise PracticeError(502, "Could not write a sound exercise just now. Try again in a moment.")


# The sample case shown on the sign-in page. Fixed, so it needs no model call to write or verify.
SAMPLE_PUBLIC = {
    "title": "Two engineers, three requests",
    "context": "You are the product manager at a 50-person B2B SaaS company with two engineers for the next quarter. "
               "Rank the three requests and say what you do first, and why.",
    "items": [
        {"id": "a", "name": "Single sign-on", "detail": "Blocks two open deals and takes 3 weeks."},
        {"id": "b", "name": "Mobile app", "detail": "Takes 12 weeks and has no data behind it."},
        {"id": "c", "name": "CSV export", "detail": "Takes 1 week and has 11 tickets in 90 days."},
    ],
}
SAMPLE_PRIVATE = {
    "top3": ["c", "a", "b"],
    "rationale": "CSV export is cheap and backed by 11 tickets, so it ships first. Single sign-on is next: it unblocks "
                 "two deals for 3 weeks of work, once sales confirms the deals are real. The mobile app costs 12 weeks "
                 "with no evidence, so it waits until there is data.",
}


def submit_sample(tools: Tools, store, lid: str, answer: str) -> dict:
    """Grade an answer to the fixed sample case. It counts as a normal practice session, but only once per
    learner: the answer key is shown with the first grade."""
    answer = answer.strip()
    if not answer:
        raise PracticeError(422, "Write your answer first.")
    if len(answer) > MAX_ANSWER_CHARS:
        raise PracticeError(422, f"Keep the answer under {MAX_ANSWER_CHARS} characters.")
    token = store.claim(lid, "sample", GRADING_SECONDS)
    if not token:
        if store.claim_kept(lid, "sample"):
            raise PracticeError(410, "You already had feedback on the sample case. You can find it in History.")
        raise PracticeError(409, "Your sample answer is already being graded. Give it a moment.")
    try:
        sid = store.create_scenario({
            "type": "prioritization", "skills": list(RUBRICS["prioritization"]), "public": SAMPLE_PUBLIC,
            "private": SAMPLE_PRIVATE, "verified": True, "verifier_notes": "fixed sample case",
            "learner_id": lid, "created_at": now(), "transcript": [],
        })
        out = submit(tools, store, lid, sid, answer)
    except Exception:
        store.release(lid, "sample", token)  # nothing was counted, so the learner can try again
        raise
    store.keep_claim(lid, "sample", token)
    return out
