"""The coach: short, one-call answers beside an exercise, a feedback screen or the interview plan.

It is not the agent loop. The server builds the context itself, so the private answer key can never
reach the model before the learner has submitted. Threads live on the scenario (cases) or on the
learner (the interview plan), so every store keeps them with no new methods."""
from .llm import text_of
from .skills import CHAT_TYPES, SKILLS
from .store import now

MAX_QUESTION = 500
MAX_DRAFT = 4000
MAX_PLAN = 1500
KEEP = 20  # messages kept in a thread
LOCKED_TYPES = CHAT_TYPES + ("interview",)  # graded from the conversation itself, so no help until scored
DEFAULT_DAILY_CAP = 20


class CoachError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status, self.message = status, message


SYSTEM = """You are a product management coach sitting beside a learner. You are not the grader and you never \
score anything. Reply in plain text, under 90 words, with no headings and no lists unless the learner asks. \
Use only the context below; if it does not hold the answer, say so.

{mode}

CONTEXT
{context}"""

MODES = {
    "case": (
        "The learner is working on the exercise and has NOT submitted. You do not know the answer key and must not "
        "guess at one. Never give a ranking, a recommendation, or text the learner could paste in as their answer. "
        "Never say which items, options or facts in the case are the important ones. "
        "{ladder}"
    ),
    "feedback": (
        "The learner has submitted and been scored. Explain the score and feedback using their own words, the grade "
        "and the answer key below. You may say what a stronger answer contains. Quote the learner, do not invent "
        "scores, and do not change them."
    ),
    "plan": (
        "The learner is looking at their interview countdown plan. Answer questions about timing, order and what to "
        "skip. You cannot change the plan: it is rebuilt from their scores. Suggest the smallest reasonable change "
        "to what they do today."
    ),
}
LADDER = {
    1: "This is hint 1: answer with one guiding question about the method or the decision criteria, for example how to compare value against cost. Do not name or compare specific items, options or numbers from the case, and do not say which part of the case matters most. Do not explain the method yet.",
    2: "This is hint 2 or later: explain the idea or method plainly, with a tiny example that is not from this case. Still do not give the answer.",
}


def daily_cap() -> int:
    import os
    try:
        return int(os.environ.get("COACH_DAILY_CAP", DEFAULT_DAILY_CAP))
    except ValueError:
        return DEFAULT_DAILY_CAP


def _used_today(learner: dict) -> int:
    usage = learner.get("coach_usage") or {}
    return usage.get("n", 0) if usage.get("day") == now().strftime("%Y-%m-%d") else 0


def left_today(learner: dict) -> int:
    return max(0, daily_cap() - _used_today(learner))


def _spend(store, lid: str) -> int:
    learner = store.get_learner(lid)
    learner["coach_usage"] = {"day": now().strftime("%Y-%m-%d"), "n": _used_today(learner) + 1}
    store.save_learner(lid, learner)
    return left_today(learner)


def _scenario(store, lid: str, sid: str) -> dict:
    sc = store.get_scenario(sid)
    if sc is None or sc.get("learner_id") != lid:
        raise CoachError(404, "That case was not found.")
    return sc


def _lock(sc: dict) -> str | None:
    if not sc.get("graded") and sc["type"] in LOCKED_TYPES:
        return "The coach opens again after your score, so the exercise stays fair."
    return None


def thread(store, lid: str, sid: str | None) -> dict:
    """What the dock shows when it opens: the saved messages, the ask count and what is left today."""
    learner = store.get_learner(lid)
    out: dict = {"left_today": left_today(learner), "locked": None}
    if sid:
        sc = _scenario(store, lid, sid)
        out.update(messages=sc.get("coach", []), asks=sc.get("coach_asks", 0), locked=_lock(sc),
                   phase="feedback" if sc.get("graded") else "case")
    else:
        plan = learner.get("coach_plan") or {}
        out.update(messages=plan.get("messages", []), asks=len([m for m in plan.get("messages", []) if m["role"] == "user"]),
                   phase="plan")
    return out


def _case_context(sc: dict, draft: str) -> str:
    parts = [f"Exercise type: {sc['type']}", f"The exercise as the learner sees it: {sc['public']}"]
    if draft.strip():
        parts.append(f"The learner's draft so far: {draft.strip()[:MAX_DRAFT]}")
    return "\n".join(parts)


def _feedback_context(store, lid: str, sid: str, sc: dict) -> str:
    grade = next((g for gid, g in store.list_grades(lid) if g.get("scenario_id") == sid), None)
    parts = [f"Exercise type: {sc['type']}", f"The exercise as the learner saw it: {sc['public']}"]
    if sc.get("answer"):
        parts.append(f"The learner's answer: {sc['answer']}")
    if sc.get("transcript"):
        parts.append(f"The conversation: {sc['transcript']}")
    parts.append(f"The answer key (now revealed): {sc['private']}")
    if grade:
        scores = [{"skill": SKILLS.get(s["skill"], s["skill"]), "score_out_of_5": s["score"],
                   "quote": s.get("quote", ""), "reason": s.get("reason", "")} for s in grade["scores"]]
        parts.append(f"The grade: {scores}. Feedback given: {grade.get('feedback', '')}")
    return "\n".join(parts)


def _plan_context(learner: dict, plan: str) -> str:
    goal = learner.get("goal") or {}
    rows = sorted(((s["mastery"], k) for k, s in learner["skills"].items() if s.get("evidence_count", 0) > 0))[:4]
    weak = ", ".join(f"{SKILLS[k].split(': ', 1)[1]} ({round(m * 100)}%)" for m, k in rows if k in SKILLS) or "none practised yet"
    return (f"Goal: {goal.get('role', 'none set')}, interview date {goal.get('interview_date') or 'not set'}.\n"
            f"Weakest practised skills: {weak}.\nThe plan on screen:\n{plan.strip()[:MAX_PLAN] or '(not sent)'}")


def ask_coach(store, llm, lid: str, text: str, sid: str | None = None, draft: str = "", plan: str = "") -> dict:
    text = text.strip()
    if not text:
        raise CoachError(422, "Write a question first.")
    if len(text) > MAX_QUESTION:
        raise CoachError(422, f"Keep each question under {MAX_QUESTION} characters.")
    learner = store.get_learner(lid)
    if left_today(learner) <= 0:
        raise CoachError(429, f"You have used today's {daily_cap()} coach messages. They reset tomorrow.")

    if sid:
        sc = _scenario(store, lid, sid)
        locked = _lock(sc)
        if locked:
            raise CoachError(409, locked)
        history, asks = sc.get("coach", []), sc.get("coach_asks", 0)
        if sc.get("graded"):
            phase, context = "feedback", _feedback_context(store, lid, sid, sc)
        else:
            phase, context = "case", _case_context(sc, draft)
    else:
        plan_state = learner.get("coach_plan") or {}
        history = plan_state.get("messages", [])
        asks = len([m for m in history if m["role"] == "user"])
        phase, context = "plan", _plan_context(learner, plan)

    hint = 1 if asks == 0 else 2
    mode = MODES[phase].format(ladder=LADDER[hint]) if phase == "case" else MODES[phase]
    messages = [{"role": m["role"], "content": m["content"]} for m in history[-KEEP:]]
    if messages and messages[0]["role"] != "user":
        messages = messages[1:]
    messages.append({"role": "user", "content": text})
    resp = llm.create(system=SYSTEM.format(mode=mode, context=context), messages=messages, max_tokens=300)
    reply = text_of(resp)
    if not reply:
        raise CoachError(502, "The coach did not answer. Try again.")

    saved = (history + [{"role": "user", "content": text}, {"role": "assistant", "content": reply}])[-KEEP:]
    if sid:
        store.update_scenario(sid, coach=saved, coach_asks=asks + 1)
    else:
        learner = store.get_learner(lid)
        learner["coach_plan"] = {"messages": saved}
        store.save_learner(lid, learner)
    left = _spend(store, lid)
    return {"reply": reply, "hint": hint if phase == "case" else None, "asks": asks + 1, "left_today": left, "phase": phase}
