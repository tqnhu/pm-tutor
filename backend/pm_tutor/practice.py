"""The practice flow without the chat loop: a structured case out, a structured grade back.

The web Practice screen needs data it can lay out (items, notes, scores), not a chat reply,
so this module runs the same tools in a fixed order: pick, write, verify, then grade and
apply. The model still writes the case and does the grading; code decides the order and
the mastery update."""
import json

from .llm import ask_json
from .skills import MAX_MOCK_ANSWERS, MOCK_KINDS, RUBRICS, SKILLS
from .store import now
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

INTERVIEW_SYSTEM = (
    "You write one customer-discovery interview case for a product manager learning on the job. "
    "B2B SaaS. The learner will interview a customer persona and then name the customer's underlying "
    "problem. The customer's stated request must differ from the underlying problem, and the "
    "underlying problem must be supported by specific past events in the persona facts (dates, "
    "numbers, what happened next), so a learner who asks about past behavior can find it. The public "
    "part must not reveal the underlying problem. Difficulty: {difficulty}. Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "situation": str, "persona_intro": str, "persona_facts": str, '
    '"stated_request": str, "underlying_problem": str}}'
)
KINDS = {"prioritization": "prioritization", "interview": "interview"}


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


def new_case(tools: Tools, llm, kind: str = "prioritization") -> dict:
    """Pick a prioritization activity, have the model write it, and return only the public part
    once it has passed verification. Two attempts, then a 502."""
    try:
        if kind not in KINDS:
            raise PracticeError(422, f"kind must be one of {list(KINDS)}")
        act = tools._t_pick_next_activity(focus_type=kind)
    except ToolError as e:
        raise PracticeError(409, str(e))
    skills = [SKILLS[s].split(": ", 1)[1] for s in act["target_skills"]]
    fmt = dict(difficulty=act["difficulty"], skills="; ".join(skills))
    system = (CASE_SYSTEM.format(n=ITEMS, **fmt) if kind == "prioritization" else INTERVIEW_SYSTEM.format(**fmt))
    clean = _clean_case if kind == "prioritization" else _clean_interview
    notes = ""
    for _ in range(2):
        prompt = "Write the case." + (f" Your previous case failed review: {notes}. Fix that." if notes else "")
        try:
            public, private = clean(ask_json(llm, system, prompt, max_tokens=2500))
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
                    "difficulty": act["difficulty"], "public": public}
        notes = verdict.get("notes") or verdict.get("error") or "not verified"
    raise PracticeError(502, "Could not write a sound case just now. Try again in a moment.")


def _owned(store, lid, scenario_id, kind=None) -> dict:
    sc = store.get_scenario(scenario_id)
    if sc is None or sc.get("learner_id") != lid:
        raise PracticeError(404, "That case was not found.")
    if sc.get("graded"):
        raise PracticeError(409, "That case was already submitted.")
    if kind and sc["type"] != kind:
        raise PracticeError(422, "That is not an interview case.")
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
        raise PracticeError(409 if "over" in out["error"] else 502, out["error"])
    return out


def submit(tools: Tools, store, lid: str, scenario_id: str, answer: str) -> dict:
    """Grade the answer, apply it to the learner model and return scores with mastery before and after."""
    answer = answer.strip()
    if not answer:
        raise PracticeError(422, "Write your answer first.")
    if len(answer) > MAX_ANSWER_CHARS:
        raise PracticeError(422, f"Keep the answer under {MAX_ANSWER_CHARS} characters.")
    sc = _owned(store, lid, scenario_id)
    if sc["type"] == "interview" and not sc["transcript"]:
        raise PracticeError(422, "Ask the customer at least one question first.")
    before = {k: round(v["mastery"] * 100) for k, v in store.get_learner(lid)["skills"].items()}
    graded = tools.call("grade_answer", {"scenario_id": scenario_id, "learner_answer": answer})
    if "error" in graded:
        raise PracticeError(502, "Grading did not pass its checks. Your answer is kept, so try submitting again.")
    applied = tools.call("update_learner_state", {"grade_id": graded["grade_id"]})
    if "error" in applied:
        raise PracticeError(500, applied["error"])
    store.update_scenario(scenario_id, graded=True)
    key = sc["private"]
    answer_key = ({"underlying_problem": key["underlying_problem"], "stated_request": key.get("stated_request", "")}
                  if sc["type"] == "interview" else {"top3": key["top3"], "rationale": key.get("rationale", "")})
    return {
        "type": sc["type"],
        "feedback": graded["feedback"],
        "scores": [{"skill": s["skill"], "name": _name(s["skill"]),
                    "score": s["score"], "quote": s["quote"], "reason": s["reason"],
                    "before": before[s["skill"]], "after": round(applied["mastery"][s["skill"]] * 100),
                    "next_review_in_days": applied["next_review_in_days"][s["skill"]]}
                   for s in graded["scores"]],
        "answer_key": answer_key,
    }


MOCK_SYSTEM = (
    "You write one mock product-management job interview for a learner. Kind: {kind}. Role: {role}. "
    "Difficulty: {difficulty}. The interviewer asks {n} questions in total; you write only the opening "
    "question, which must be answerable from the learner's own experience or reasoning, with no hidden "
    "information. 'setting' is one or two sentences describing the company and who is interviewing. "
    "'private' is for the interviewer only: concrete things a strong answer would contain, and three "
    "follow-up ideas that probe deeper or challenge the answer.\n"
    'JSON: {{"setting": str, "opening_question": str, "private": str}}'
)


def new_mock(tools: Tools, llm, kind: str) -> dict:
    """Start a mock interview for the learner's goal role. Returns the opening question only."""
    if kind not in MOCK_KINDS:
        raise PracticeError(422, f"kind must be one of {list(MOCK_KINDS)}")
    learner = tools.store.get_learner(tools.learner_id)
    goal = learner.get("goal") or {}
    role = (goal.get("role") or "Product manager").strip()
    level = (goal.get("level") or "").strip()
    mastery = min(learner["skills"][k]["mastery"] for k in RUBRICS["mock_interview"])
    difficulty = "easy" if mastery < 0.4 else "medium" if mastery < 0.7 else "hard"
    notes = ""
    for _ in range(2):
        prompt = "Write the interview." + (f" Your previous attempt failed review: {notes}. Fix that." if notes else "")
        try:
            raw = ask_json(llm, MOCK_SYSTEM.format(kind=kind, role=role, difficulty=difficulty, n=MAX_MOCK_ANSWERS),
                           prompt, max_tokens=1500)
            if not all(str(raw.get(f, "")).strip() for f in ("setting", "opening_question", "private")):
                raise ValueError("setting, opening_question and private are all required")
            public = {"kind": kind, "role": role, "level": level, "setting": str(raw["setting"]).strip(),
                      "opening_question": str(raw["opening_question"]).strip()}
            made = tools.call("create_scenario", {"type": "mock_interview", "skills": list(RUBRICS["mock_interview"]),
                                                  "public": public, "private": {"notes": str(raw["private"]).strip()}})
            if "error" in made:
                raise ValueError(made["error"])
        except ValueError as e:
            notes = str(e)
            continue
        verdict = tools.call("verify_scenario", {"scenario_id": made["scenario_id"]})
        if verdict.get("verified"):
            return {"scenario_id": made["scenario_id"], "public": public, "answers_left": MAX_MOCK_ANSWERS}
        notes = verdict.get("notes") or verdict.get("error") or "not verified"
    raise PracticeError(502, "Could not write a sound interview just now. Try again in a moment.")


def mock_answer(tools: Tools, store, lid: str, scenario_id: str, answer: str) -> dict:
    answer = answer.strip()
    if not answer:
        raise PracticeError(422, "Write your answer first.")
    if len(answer) > MAX_ANSWER_CHARS:
        raise PracticeError(422, f"Keep the answer under {MAX_ANSWER_CHARS} characters.")
    _owned(store, lid, scenario_id, "mock_interview")
    out = tools.call("interviewer_reply", {"scenario_id": scenario_id, "answer": answer})
    if "error" in out:
        raise PracticeError(409 if "over" in out["error"] else 502, out["error"])
    return out


def mock_finish(tools: Tools, store, lid: str, scenario_id: str) -> dict:
    """Grade the whole interview, apply it to the learner model, and return scores plus the transcript."""
    sc = _owned(store, lid, scenario_id, "mock_interview")
    if len(sc["transcript"]) < MAX_MOCK_ANSWERS:
        raise PracticeError(409, f"Answer all {MAX_MOCK_ANSWERS} questions first.")
    before = {k: round(v["mastery"] * 100) for k, v in store.get_learner(lid)["skills"].items()}
    graded = tools.call("grade_answer", {"scenario_id": scenario_id, "learner_answer": ""})
    if "error" in graded:
        raise PracticeError(502, "Grading did not pass its checks. Your answers are kept, so try again.")
    applied = tools.call("update_learner_state", {"grade_id": graded["grade_id"]})
    if "error" in applied:
        raise PracticeError(500, applied["error"])
    store.update_scenario(scenario_id, graded=True)
    return {
        "type": "mock_interview", "kind": sc["public"]["kind"], "feedback": graded["feedback"],
        "transcript": [{"q": e["q"], "a": e["a"]} for e in sc["transcript"]],
        "scores": [{"skill": s["skill"], "name": _name(s["skill"]), "score": s["score"],
                    "quote": s["quote"], "reason": s["reason"], "before": before[s["skill"]],
                    "after": round(applied["mastery"][s["skill"]] * 100),
                    "next_review_in_days": applied["next_review_in_days"][s["skill"]]}
                   for s in graded["scores"]],
    }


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
    """Grade an answer to the fixed sample case. It counts as a normal practice session for the learner."""
    answer = answer.strip()
    if not answer:
        raise PracticeError(422, "Write your answer first.")
    sid = store.create_scenario({
        "type": "prioritization", "skills": list(RUBRICS["prioritization"]), "public": SAMPLE_PUBLIC,
        "private": SAMPLE_PRIVATE, "verified": True, "verifier_notes": "fixed sample case",
        "learner_id": lid, "created_at": now(), "transcript": [],
    })
    return submit(tools, store, lid, sid, answer)
