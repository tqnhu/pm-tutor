"""The practice flow without the chat loop: a structured case out, a structured grade back.

The web Practice screen needs data it can lay out (items, notes, scores), not a chat reply,
so this module runs the same tools in a fixed order: pick, write, verify, then grade and
apply. The model still writes the case and does the grading; code decides the order and
the mastery update."""
import json

from .llm import ask_json
from .skills import SKILLS
from .tools import ToolError, Tools

MAX_ANSWER_CHARS = 4000
ITEMS = 6

CASE_SYSTEM = (
    "You write one prioritization case for a product manager learning on the job. B2B SaaS, "
    "realistic, solvable from the evidence shown. Give exactly {n} candidate items with short "
    "ids (a to f), each with a one-line name and a detail of two or three sentences containing "
    "concrete evidence (customers affected, revenue, effort, deadlines). One or two items must "
    "be tempting but weaker (a loud request, a pet project). The private answer key lists the "
    "best three item ids in order and a short rationale. Do not hint at the answer in the public "
    "part. Difficulty: {difficulty}. Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "context": str, "items": [{{"id": str, "name": str, "detail": str}}], '
    '"answer_key": {{"top3": [str], "rationale": str}}}}'
)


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


def new_case(tools: Tools, llm) -> dict:
    """Pick a prioritization activity, have the model write it, and return only the public part
    once it has passed verification. Two attempts, then a 502."""
    try:
        act = tools._t_pick_next_activity(focus_type="prioritization")
    except ToolError as e:
        raise PracticeError(409, str(e))
    skills = [SKILLS[s].split(": ", 1)[1] for s in act["target_skills"]]
    system = CASE_SYSTEM.format(n=ITEMS, difficulty=act["difficulty"], skills="; ".join(skills))
    notes = ""
    for _ in range(2):
        prompt = "Write the case." + (f" Your previous case failed review: {notes}. Fix that." if notes else "")
        try:
            public, private = _clean_case(ask_json(llm, system, prompt, max_tokens=2500))
            made = tools.call("create_scenario", {"type": act["type"], "skills": act["target_skills"],
                                                  "public": public, "private": private})
            if "error" in made:
                raise ValueError(made["error"])
        except ValueError as e:
            notes = str(e)
            continue
        verdict = tools.call("verify_scenario", {"scenario_id": made["scenario_id"]})
        if verdict.get("verified"):
            return {"scenario_id": made["scenario_id"], "focus_skill": act["focus_skill"],
                    "difficulty": act["difficulty"], "public": public}
        notes = verdict.get("notes") or verdict.get("error") or "not verified"
    raise PracticeError(502, "Could not write a sound case just now. Try again in a moment.")


def submit(tools: Tools, store, lid: str, scenario_id: str, answer: str) -> dict:
    """Grade the answer, apply it to the learner model and return scores with mastery before and after."""
    answer = answer.strip()
    if not answer:
        raise PracticeError(422, "Write your answer first.")
    if len(answer) > MAX_ANSWER_CHARS:
        raise PracticeError(422, f"Keep the answer under {MAX_ANSWER_CHARS} characters.")
    sc = store.get_scenario(scenario_id)
    if sc is None or sc.get("learner_id") != lid:
        raise PracticeError(404, "That case was not found.")
    if sc.get("graded"):
        raise PracticeError(409, "That case was already submitted.")
    before = {k: round(v["mastery"] * 100) for k, v in store.get_learner(lid)["skills"].items()}
    graded = tools.call("grade_answer", {"scenario_id": scenario_id, "learner_answer": answer})
    if "error" in graded:
        raise PracticeError(502, "Grading did not pass its checks. Your answer is kept, so try submitting again.")
    applied = tools.call("update_learner_state", {"grade_id": graded["grade_id"]})
    if "error" in applied:
        raise PracticeError(500, applied["error"])
    store.update_scenario(scenario_id, graded=True)
    key = sc["private"]
    return {
        "feedback": graded["feedback"],
        "scores": [{"skill": s["skill"], "name": _name(s["skill"]),
                    "score": s["score"], "quote": s["quote"], "reason": s["reason"],
                    "before": before[s["skill"]], "after": round(applied["mastery"][s["skill"]] * 100),
                    "next_review_in_days": applied["next_review_in_days"][s["skill"]]}
                   for s in graded["scores"]],
        "answer_key": {"top3": key["top3"], "rationale": key.get("rationale", "")},
    }
