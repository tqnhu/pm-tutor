"""The nine tutor tools. Five are plain code (get_learner_state, pick_next_activity,
set_goal, create_scenario, update_learner_state); four make their own model call
(verify_scenario, persona_reply, interviewer_reply, grade_answer). create_scenario is
code: the main model writes the content. The model never writes mastery directly."""
import inspect
import json
import re
from datetime import date, timedelta

from . import experiment
from .llm import ask_json
from .jobad import clean_brief
from .skills import (CHAT_PREFIXES, CHAT_TYPES, CRUNCH_DAYS, IN_SCOPE, INTERVIEW_PREFIX, MAX_INTERVIEW_QUESTIONS,
                     MAX_MOCK_ANSWERS, MAX_PUSHBACK_REPLIES, MOCK_KINDS, RUBRICS, SCENARIO_TYPES, SKILLS,
                     TYPE_BY_PREFIX, difficulty_for, review_days, update_mastery)
from .store import now


class ToolError(Exception):
    pass


MOVED_ON = "This conversation moved on before your message was answered. Check the latest reply, then send again."


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", str(s)).strip().casefold()


MAX_QUOTE_PIECES, MIN_PIECE_WORDS = 3, 2


def _is_excerpt(quote: str, haystack: str) -> bool:
    """True if the quote is the learner's own words: one exact excerpt, or a few exact excerpts in order
    joined by '...'. Every word shown must still come from the learner; only the join is allowed."""
    q = _norm(quote)
    if not q:
        return False
    if q in haystack:
        return True
    pieces = [p.strip(" .,;:-") for p in re.split(r"\.{3,}|\u2026", q)]
    pieces = [p for p in pieces if p]
    if not 1 < len(pieces) <= MAX_QUOTE_PIECES or any(len(p.split()) < MIN_PIECE_WORDS for p in pieces):
        return False
    pos = 0
    for p in pieces:
        i = haystack.find(p, pos)
        if i < 0:
            return False
        pos = i + len(p)
    return True


SOLVE_SYSTEM = (
    "You are an experienced product manager. Solve the scenario you are given: "
    "choose the top three items and explain briefly. Also list anything ambiguous, "
    "contradictory or missing that would stop a careful reader from answering. "
    'JSON: {"top3": [item ids], "reasoning": str, "problems": [str]}'
)
COMPARE_SYSTEM = (
    "You check teaching scenarios before a learner sees them. Set verified to true only if "
    "(a) the scenario has no contradictions or missing information needed to answer, "
    "(b) the answer key is defensible given the evidence shown, and (c) the blind solution "
    "agrees with the key, or differs in a way that shows the key is one reasonable view. "
    "Also set verified to false if the business and situation described are not a plausible real-world combination. "
    'JSON: {"verified": bool, "notes": str}'
)
CONSISTENCY_SYSTEM = (
    "You check a customer-interview scenario before a learner sees it. Set verified to true "
    "only if the persona facts are internally consistent, the underlying problem is supported "
    "by the persona facts, the stated request differs from the underlying problem (so the "
    "learner must dig), and the public intro does not reveal the underlying problem. "
    "Also set verified to false if the business and situation described are not a plausible real-world combination. "
    'JSON: {"verified": bool, "notes": str}'
)
MOCK_CHECK_SYSTEM = (
    "You check a mock job-interview scenario before a learner sees it. Set verified to true only if "
    "(a) the opening question is a realistic question for the stated role, level and kind, and can be "
    "answered from the learner's own experience or reasoning without hidden information, "
    "(b) the private notes list concrete things a strong answer would contain, "
    "(c) the follow-ups probe deeper or challenge the answer rather than repeat the opening question, and "
    "(d) the public part does not leak the private notes, and "
    "(e) if a company_style is given, the setting and question fit that kind of company. "
    'JSON: {"verified": bool, "notes": str}'
)
REVIEW_SYSTEM = (
    "You check a teaching case before a learner sees it. Set verified to true only if (a) the public part has "
    "everything needed to answer and no contradictions, including numbers: multiply out any revenue, "
    "customer count, conversion rate and price given, and set verified to false if they cannot all be "
    "true at once, naming the mismatch in notes, (b) the private notes are concrete and defensible given "
    "the public part, (c) the public part does not give the private notes away, and (d) the business and situation "
    "described are a plausible real-world combination. "
    'JSON: {"verified": bool, "notes": str}'
)
NUMBERS_SYSTEM = (
    "You check the arithmetic of a teaching case. List every figure in the public part that can be tied to another "
    "(customers x price = revenue, signups x conversion x price = new revenue per year, a percentage of a total, "
    "costs against savings). For each link, multiply it out and compare with the stated total. A yearly flow such "
    "as signups x conversion x price cannot exceed the stated total revenue or ARR unless the text says why; do not "
    "invent explanations the text does not give. If a link cannot be made to agree within about 15 percent, or you "
    "are unsure, set consistent to false and name it in mismatch. If there are no linked figures, set consistent to "
    'true. JSON: {"checks": [{"link": str, "computed": str, "stated": str, "agrees": bool}], '
    '"consistent": bool, "mismatch": str}'
)
PUSHBACK_CHECK_SYSTEM = (
    "You check a stakeholder-pushback exercise before a learner sees it. Set verified to true only if (a) the "
    "opening message is a realistic objection from this stakeholder to a decision the learner made, (b) the "
    "stakeholder has a real, specific concern in the private notes that a good reply could address, (c) the "
    "private notes describe what a strong reply does, and (d) the public part does not leak the private notes. "
    'JSON: {"verified": bool, "notes": str}'
)
STAKEHOLDER_SYSTEM = (
    "You role-play a stakeholder at a software company who disagrees with a product manager's decision. You have just "
    "read the manager's latest reply. Respond in character in at most three sentences. Stay firm but fair: if the "
    "manager listened and gave real evidence, soften a little; if they dodged or gave nothing specific, push on "
    "that. The private notes hold your real concern, one fact you will share only if the manager asks for it, and "
    "what would persuade you. Voice your objection in your own words without citing that fact or any figure, deal "
    "or name from the notes unless the manager asks about it. Never give feedback, hints or praise, never mention "
    "that this is practice, and never quote or reveal the private notes.\n\nStakeholder: {who}\n\nPrivate notes:\n{private}"
)
INTERVIEWER_SYSTEM = (
    "You are a product management interviewer in a mock interview. You have just heard the candidate's answer. "
    "Ask exactly one follow-up question, at most two sentences. Probe the weakest or vaguest part of the answer, "
    "or challenge a claim, using the interviewer notes for ideas. Do not give feedback, hints or praise, do not "
    "answer for the candidate, and do not mention that this is practice.\n\nInterviewer notes:\n{private}"
)
PERSONA_SYSTEM = (
    "You role-play a customer being interviewed by a product manager. Stay in character, "
    "first person, one to four sentences. Answer only what was asked. Do not volunteer your "
    "underlying problem; reveal it only when asked about specific past events or what happened "
    "next. If you are asked outright what your problem is, what is wrong or what annoys you, answer only with how "
    "it felt in general terms and do not name the cause. Never contradict the facts below and never invent facts that conflict with them. "
    "Never mention that you are playing a role.\n\nPrivate persona information:\n{private}"
)
GRADE_SYSTEM = (
    "You grade a product-management learner against a rubric. Score each listed skill from 1 to 5 "
    "(3 means the idea is present but shallow). For every score, 'quote' must be an exact excerpt "
    "(at most 30 words) copied from the learner's own words (their answer or their interview "
    "questions), never from the customer or the scenario. Quote one unbroken stretch of their words: never join "
    "two pieces with '...' or 'and'. If several sentences support a score, quote the single best sentence. "
    "'reason' is one sentence. 'feedback' is "
    "3 to 5 concrete sentences with one strength and one thing to improve.\n"
    'JSON: {{"scores": [{{"skill": str, "score": int, "quote": str, "reason": str}}], "feedback": str}}\n'
    "Skills and rubric:\n{rubric}"
)

SCHEMAS = [
    {
        "name": "get_learner_state",
        "description": "Read the learner's skills (mastery 0-1, due for review), recent misconceptions and rolling summary.",
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "set_goal",
        "description": (
            "Record that the learner is preparing for a job interview. Ask for the target role; the interview date is "
            "optional. Interview practice is only offered when a goal exists or the learner asks for it. Pass "
            "clear=true to remove the goal."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "role": {"type": "string"},
                "interview_date": {"type": "string", "description": "YYYY-MM-DD"},
                "level": {"type": "string"},
                "company_style": {"type": "string", "description": "Big tech, Startup, B2B enterprise or Consumer"},
                "clear": {"type": "boolean"},
            },
        },
    },
    {
        "name": "pick_next_activity",
        "description": (
            "Choose the next activity from the weakest due sub-skill. Returns focus skill, scenario type and difficulty. "
            "Pass focus_type only when the learner explicitly asks for that kind of practice."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"focus_type": {"type": "string", "enum": list(SCENARIO_TYPES)}},
        },
    },
    {
        "name": "create_scenario",
        "description": (
            "Store a scenario you wrote. 'public' is what the learner sees; 'private' is the answer key or "
            "persona facts and is never shown. Prioritization public: {title, situation, items:[{id,name,evidence,effort}]}; "
            "private: {recommended_top3:[ids], reasoning, traps:[...]}. Interview public: {title, situation, persona_intro}; "
            "private: {persona_facts, stated_request, underlying_problem}. Mock interview public: {title, role, level, kind "
            "(behavioral|product_sense|metrics|strategy), company_context, opening_question}; private: {what_good_looks_like:[...], "
            "followups:[...], red_flags:[...]}. Must be verified before use."
        ),
        "input_schema": {
            "type": "object",
            "properties": {
                "type": {"type": "string", "enum": list(SCENARIO_TYPES)},
                "skills": {"type": "array", "items": {"type": "string"}},
                "public": {"type": "object"},
                "private": {"type": "object"},
            },
            "required": ["type", "skills", "public", "private"],
        },
    },
    {
        "name": "verify_scenario",
        "description": "Independently check a scenario. Required before showing it, simulating the persona, or grading.",
        "input_schema": {
            "type": "object",
            "properties": {"scenario_id": {"type": "string"}},
            "required": ["scenario_id"],
        },
    },
    {
        "name": "persona_reply",
        "description": "Interview scenarios only: the simulated customer answers the learner's question. Pass the learner's question verbatim.",
        "input_schema": {
            "type": "object",
            "properties": {"scenario_id": {"type": "string"}, "question": {"type": "string"}},
            "required": ["scenario_id", "question"],
        },
    },
    {
        "name": "interviewer_reply",
        "description": (
            "Mock interview scenarios only: pass the learner's answer to the interviewer's current question, verbatim. "
            "Returns the interviewer's next follow-up, or done=true after the last answer."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"scenario_id": {"type": "string"}, "answer": {"type": "string"}},
            "required": ["scenario_id", "answer"],
        },
    },
    {
        "name": "grade_answer",
        "description": (
            "Grade the learner against the rubric. For prioritization pass their ranking and reasoning; for interviews "
            "pass their two-sentence summary of the customer's underlying problem. For mock interviews the answers are already "
            "recorded: omit learner_answer, or pass any closing remark. Returns scores with quotes and feedback."
        ),
        "input_schema": {
            "type": "object",
            "properties": {"scenario_id": {"type": "string"}, "learner_answer": {"type": "string"}},
            "required": ["scenario_id"],
        },
    },
    {
        "name": "update_learner_state",
        "description": "Apply a grade to the learner's mastery and record misconceptions you observed. Call once per grade.",
        "input_schema": {
            "type": "object",
            "properties": {
                "grade_id": {"type": "string"},
                "misconceptions": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {"skill": {"type": "string"}, "note": {"type": "string"}},
                        "required": ["skill", "note"],
                    },
                },
            },
            "required": ["grade_id"],
        },
    },
]


KEEP_JOB = object()  # set_goal leaves the saved job ad summary as it is unless it is given one


def job_of(learner) -> dict | None:
    """The job ad summary that practice is aimed at. Kept but unused while the goal is general skills."""
    goal = learner.get("goal")
    return goal.get("job") if wants_interview(goal) else None


def wants_interview(goal) -> bool:
    """A goal unlocks interview skills unless the learner chose general skills."""
    return bool(goal) and goal.get("focus", "interview") != "general"


class Tools:
    def __init__(self, store, llm, learner_id, session_id):
        self.store, self.llm = store, llm
        self.learner_id, self.session_id = learner_id, session_id
        self.turn_created: list[str] = []

    # ---- harness hooks -------------------------------------------------
    def begin_turn(self):
        self.turn_created = []

    def unverified(self):
        """Scenarios created this turn that have not passed verification."""
        out = []
        for sid in self.turn_created:
            sc = self.store.get_scenario(sid)
            if not sc["verified"]:
                out.append((sid, sc["verifier_notes"]))
        return out

    def call(self, name, args):
        fn = getattr(self, f"_t_{name}", None)
        if fn is None:
            return {"error": f"unknown tool {name}"}
        try:
            inspect.signature(fn).bind(**args)
        except TypeError as e:
            return {"error": f"bad arguments: {e}"}
        try:
            return fn(**args)
        except (ToolError, ValueError) as e:
            return {"error": str(e)}

    # ---- helpers -------------------------------------------------------
    def _scenario(self, scenario_id, need_verified=False):
        sc = self.store.get_scenario(scenario_id)
        if sc is None or sc.get("learner_id") != self.learner_id:
            raise ToolError(f"unknown scenario_id {scenario_id}")   # same message for someone else's case
        if need_verified and not sc["verified"]:
            raise ToolError("scenario is not verified; call verify_scenario first "
                            "(and fix it if verification failed)")
        return sc

    def _save_turn(self, scenario_id, transcript, **fields):
        """Save the transcript with its new last turn, unless another turn was saved while the model was replying."""
        def add(sc):
            if len(sc["transcript"]) != len(transcript) - 1:
                raise ToolError(MOVED_ON)
            return {"transcript": [*sc["transcript"], transcript[-1]], **fields}
        self.store.change_scenario(scenario_id, add)

    # ---- tools ---------------------------------------------------------
    def _t_get_learner_state(self):
        learner = self.store.get_learner(self.learner_id)
        t = now()
        skills = [
            {"skill": k, "name": SKILLS.get(k, k), "mastery": round(v["mastery"], 2),
             "evidence_count": v["evidence_count"], "due": v["next_review"] <= t,
             "last_practiced": v["last_practiced"]}
            for k, v in learner["skills"].items()
        ]
        out = {"skills": skills, "misconceptions": learner["misconceptions"][-10:],
               "summary": learner["summary"], "goal": learner["goal"]}
        days = self._days_left(learner)
        if days is not None:
            out["days_to_interview"] = days
        return out

    @staticmethod
    def _days_left(learner):
        goal = learner.get("goal") or {}
        if not goal.get("interview_date"):
            return None
        return (date.fromisoformat(goal["interview_date"]) - now().date()).days

    def _t_set_goal(self, role="", interview_date="", level="", company_style="", clear=False,
                    focus="interview", days=None, minutes=20, job=KEEP_JOB):
        learner = self.store.get_learner(self.learner_id)
        if clear:
            learner["goal"] = None
            self.store.save_learner(self.learner_id, learner)
            return {"goal": None}
        if focus not in ("interview", "general"):
            raise ToolError("focus must be 'interview' or 'general'")
        days = [0, 1, 2, 3, 4] if days is None else sorted(set(days))
        if not days or any(d not in range(7) for d in days):
            raise ToolError("days must be weekday numbers 0 (Monday) to 6 (Sunday), at least one")
        if minutes not in (10, 20, 30):
            raise ToolError("minutes must be 10, 20 or 30")
        if focus == "general":
            role, interview_date = role.strip() or "General skills", ""
        elif not role.strip():
            raise ToolError("role is required, for example 'Senior PM, B2B SaaS'")
        goal = {"role": role.strip(), "level": level.strip(), "company_style": company_style.strip(),
                "interview_date": "", "focus": focus, "days": days, "minutes": minutes}
        saved = learner.get("goal") or {}
        job = saved.get("job") if job is KEEP_JOB else clean_brief(job)
        if job:
            goal["job"] = job
        if interview_date:
            try:
                d = date.fromisoformat(interview_date)
            except ValueError:
                raise ToolError("interview_date must look like 2027-01-31")
            if d < now().date() and d.isoformat() != saved.get("interview_date"):
                raise ToolError("interview_date is in the past")
            goal["interview_date"] = d.isoformat()
        learner["goal"] = goal
        self.store.save_learner(self.learner_id, learner)
        out = {"goal": goal}
        days = self._days_left(learner)
        if days is not None:
            out["days_to_interview"] = days
        return out

    def _t_pick_next_activity(self, focus_type=None):
        learner = self.store.get_learner(self.learner_id)
        t = now()
        items = [(k, v) for k, v in learner["skills"].items() if k in IN_SCOPE]
        days = self._days_left(learner)
        is_int = lambda k: k.startswith(INTERVIEW_PREFIX)
        if focus_type is None:
            items = [kv for kv in items if kv[0].split(".")[0] in CHAT_PREFIXES]
        if focus_type is not None:
            if focus_type not in SCENARIO_TYPES:
                raise ToolError(f"focus_type must be one of {SCENARIO_TYPES}")
            items = [kv for kv in items if TYPE_BY_PREFIX[kv[0].split(".")[0]] == focus_type]
        elif not wants_interview(learner["goal"]):
            items = [kv for kv in items if not is_int(kv[0])]   # no goal: skill-building only
        elif days is not None and 0 <= days <= CRUNCH_DAYS:
            items = [kv for kv in items if is_int(kv[0])]       # close to the date: interview skills only
        pool = [kv for kv in items if kv[1]["next_review"] <= t] or items
        skill, v = min(pool, key=lambda kv: kv[1]["mastery"])
        stype = TYPE_BY_PREFIX[skill.split(".")[0]]
        return {"focus_skill": skill, "type": stype,
                "difficulty": difficulty_for(v["mastery"]),
                "target_skills": list(RUBRICS[stype])}

    def _t_create_scenario(self, type, skills, public, private):
        if type not in SCENARIO_TYPES:
            raise ToolError(f"type must be one of {SCENARIO_TYPES}")
        bad = [s for s in skills if s not in RUBRICS[type]]
        if bad or not skills:
            raise ToolError(f"skills must be a non-empty subset of {list(RUBRICS[type])}; got {skills}")
        if not public or not private:
            raise ToolError("public and private must both be non-empty")
        extra = {}
        if type == "mock_interview":
            if public.get("kind") not in MOCK_KINDS:
                raise ToolError(f"public.kind must be one of {MOCK_KINDS}")
            if not str(public.get("opening_question", "")).strip():
                raise ToolError("public.opening_question is required")
            extra["pending_question"] = public["opening_question"]
        if type == "pushback":
            if not str(public.get("opening_message", "")).strip():
                raise ToolError("public.opening_message is required")
            extra["pending_question"] = public["opening_message"]
        sid = self.store.create_scenario({
            **extra,
            "type": type, "skills": skills, "public": public, "private": private,
            "verified": False, "verifier_notes": "", "learner_id": self.learner_id,
            "created_at": now(), "transcript": [],
        })
        self.turn_created.append(sid)
        return {"scenario_id": sid, "status": "unverified",
                "next": "Call verify_scenario before showing this to the learner.",
                "public": public}

    def _t_verify_scenario(self, scenario_id):
        sc = self._scenario(scenario_id)
        if sc["type"] == "prioritization":
            blind = ask_json(self.llm, SOLVE_SYSTEM, json.dumps(sc["public"]))
            verdict = ask_json(self.llm, COMPARE_SYSTEM, json.dumps(
                {"public": sc["public"], "answer_key": sc["private"], "blind_solution": blind}))
        elif sc["type"] == "mock_interview":
            verdict = ask_json(self.llm, MOCK_CHECK_SYSTEM, json.dumps(
                {"public": sc["public"], "private": sc["private"]}))
        elif sc["type"] == "pushback":
            verdict = ask_json(self.llm, PUSHBACK_CHECK_SYSTEM, json.dumps(
                {"public": sc["public"], "private": sc["private"]}))
        elif sc["type"] == "experiment":  # code checks the numbers and the answer; the model only reads the story
            wrong = experiment.problem(sc["public"], sc["private"])
            verdict = {"verified": False, "notes": wrong} if wrong else ask_json(
                self.llm, experiment.CHECK_SYSTEM, json.dumps(
                    {f: sc["public"][f] for f in ("title", "context", "people")}
                    | {m["role"]: m["name"] for m in sc["public"]["metrics"]}))
        elif sc["type"] in ("strategy", "prd", "critique", "metrics"):
            verdict = None
            if sc["type"] == "strategy":  # strategy cases lean on numbers: multiply them out in a step of their own
                nums = ask_json(self.llm, NUMBERS_SYSTEM, json.dumps(sc["public"]))
                if nums.get("consistent") is not True:
                    verdict = {"verified": False, "notes": "Numbers do not reconcile: " + str(nums.get("mismatch", ""))}
            if verdict is None:
                verdict = ask_json(self.llm, REVIEW_SYSTEM, json.dumps(
                    {"kind": sc["type"], "public": sc["public"], "private": sc["private"]}))
        else:
            verdict = ask_json(self.llm, CONSISTENCY_SYSTEM, json.dumps(
                {"public": sc["public"], "private": sc["private"]}))
        verified = verdict.get("verified") is True
        notes = str(verdict.get("notes", ""))
        self.store.update_scenario(scenario_id, verified=verified, verifier_notes=notes)
        return {"scenario_id": scenario_id, "verified": verified, "notes": notes}

    def _t_persona_reply(self, scenario_id, question):
        sc = self._scenario(scenario_id, need_verified=True)
        if sc["type"] != "interview":
            raise ToolError("persona_reply only works for interview scenarios")
        transcript = sc["transcript"]
        if len(transcript) >= MAX_INTERVIEW_QUESTIONS:
            raise ToolError("interview is over; ask the learner for their summary of the underlying problem")
        messages = []
        for ex in transcript:
            messages += [{"role": "user", "content": ex["q"]}, {"role": "assistant", "content": ex["a"]}]
        messages.append({"role": "user", "content": question})
        resp = self.llm.create(
            system=PERSONA_SYSTEM.format(private=json.dumps(sc["private"])),
            messages=messages, max_tokens=300)
        answer = "".join(b["text"] for b in resp["content"] if b["type"] == "text").strip()
        transcript.append({"q": question, "a": answer})
        self._save_turn(scenario_id, transcript)
        return {"answer": answer, "questions_left": MAX_INTERVIEW_QUESTIONS - len(transcript)}

    def _t_interviewer_reply(self, scenario_id, answer):
        sc = self._scenario(scenario_id, need_verified=True)
        if sc["type"] not in CHAT_TYPES:
            raise ToolError("interviewer_reply only works for mock interview and pushback scenarios")
        if not answer.strip():
            raise ToolError("answer is empty")
        push = sc["type"] == "pushback"
        limit = MAX_PUSHBACK_REPLIES if push else MAX_MOCK_ANSWERS
        transcript = sc["transcript"]
        if len(transcript) >= limit:
            raise ToolError("the conversation is over; call grade_answer")
        transcript.append({"q": sc["pending_question"], "a": answer})
        if len(transcript) >= limit:
            self._save_turn(scenario_id, transcript)
            closing = "Okay, let us leave it there for now." if push else "Thank you, that is all my questions."
            return {"done": True, "interviewer": closing, "answers_left": 0}
        pub = sc["public"]
        if push:
            system = STAKEHOLDER_SYSTEM.format(who=f"{pub.get('stakeholder_name')}, {pub.get('stakeholder_role')}. {pub.get('situation')}",
                                               private=json.dumps(sc["private"]))
            payload = {"exchange_so_far": [{"stakeholder": e["q"], "product_manager": e["a"]} for e in transcript]}
        else:
            system = INTERVIEWER_SYSTEM.format(private=json.dumps(sc["private"]))
            payload = {"role": pub.get("role"), "level": pub.get("level"), "kind": pub.get("kind"),
                       "company_style": pub.get("company_style"),
                       "exchange_so_far": [{"interviewer": e["q"], "candidate": e["a"]} for e in transcript]}
        resp = self.llm.create(system=system, messages=[{"role": "user", "content": json.dumps(payload)}], max_tokens=200)
        follow = "".join(b["text"] for b in resp["content"] if b["type"] == "text").strip()
        if not follow:
            raise ToolError("no reply was produced; call interviewer_reply again with the same answer")
        self._save_turn(scenario_id, transcript, pending_question=follow)
        return {"done": False, "interviewer": follow, "answers_left": limit - len(transcript)}

    def _t_grade_answer(self, scenario_id, learner_answer=""):
        sc = self._scenario(scenario_id, need_verified=True)
        rubric = RUBRICS[sc["type"]]
        payload = {"scenario_public": sc["public"], "answer_key": sc["private"],
                   "learner_answer": learner_answer}
        allowed = learner_answer
        if sc["type"] in CHAT_TYPES:
            if not sc["transcript"]:
                raise ToolError("no replies have been recorded yet" if sc["type"] == "pushback" else "no interview answers have been recorded yet")
            who = ("stakeholder", "product_manager") if sc["type"] == "pushback" else ("interviewer", "candidate")
            payload["interview_transcript"] = [{who[0]: e["q"], who[1]: e["a"]} for e in sc["transcript"]]
            allowed += "\n" + "\n".join(e["a"] for e in sc["transcript"])
        elif not learner_answer.strip():
            raise ToolError("learner_answer is required for this scenario type")
        if sc["type"] == "interview":
            if not sc["transcript"]:
                raise ToolError("no interview questions have been asked yet")
            payload["interview_transcript"] = [
                {"learner_question": e["q"], "customer_answer": e["a"]} for e in sc["transcript"]]
            allowed += "\n" + "\n".join(e["q"] for e in sc["transcript"])
        wrong_call = False
        if sc["type"] == "experiment":
            wrong_call = experiment.decision_in(learner_answer) != sc["private"]["decision"]
            payload["decision_check"] = ("The learner's decision is not the one the data supports: score exp.decision 1 or 2."
                                         if wrong_call else "The learner's decision is the one the data supports.")
        system = GRADE_SYSTEM.format(rubric="\n".join(
            f"- {k}: 5 = {hi}; 1 = {lo}" for k, (hi, lo) in rubric.items()))
        user = json.dumps(payload)
        result, problems = None, []
        for _ in range(2):  # grade once, regrade once if validation fails
            attempt = user if not problems else (
                user + "\n\nYour previous attempt was rejected: " + "; ".join(problems) + ". Fix these.")
            result = ask_json(self.llm, system, attempt)
            problems = self._validate_scores(result, rubric, allowed)
            if not problems:
                break
        if problems:
            raise ToolError("grader output failed validation: " + "; ".join(problems))
        scores = [{"skill": s["skill"], "score": int(s["score"]), "quote": s["quote"],
                   "reason": s.get("reason", "")} for s in result["scores"]]
        for s in scores:  # the right decision is known, so the model cannot give credit for a wrong one
            if wrong_call and s["skill"] == "exp.decision" and s["score"] > experiment.WRONG_DECISION_MAX:
                s.update(score=experiment.WRONG_DECISION_MAX,
                         reason=f"The data supports \u201c{experiment.DECISIONS[sc['private']['decision']]}\u201d. {sc['private']['why']}")
        gid = self.store.create_grade(self.learner_id, {
            "scenario_id": scenario_id, "scores": scores,
            "feedback": str(result.get("feedback", "")), "applied": False, "created_at": now()})
        return {"grade_id": gid, "scores": scores, "feedback": result.get("feedback", "")}

    @staticmethod
    def _validate_scores(result, rubric, allowed_text):
        problems = []
        scores = result.get("scores")
        if not isinstance(scores, list):
            return ["'scores' must be a list"]
        seen = [s.get("skill") for s in scores if isinstance(s, dict)]
        if sorted(seen) != sorted(rubric):
            problems.append(f"scores must cover exactly these skills once each: {list(rubric)}")
        haystack = _norm(allowed_text)
        for s in scores:
            if not isinstance(s, dict):
                problems.append("each score must be an object")
                continue
            v = s.get("score")
            ok = (isinstance(v, int) and not isinstance(v, bool)) or (isinstance(v, float) and v.is_integer())
            if not ok or not 1 <= int(v) <= 5:
                problems.append(f"{s.get('skill')}: score must be an integer from 1 to 5")
            if not _is_excerpt(s.get("quote", ""), haystack):
                problems.append(f"{s.get('skill')}: quote is not an exact excerpt of the learner's own words (one unbroken stretch, no '...' or 'and' joins)")
        return problems

    def _t_update_learner_state(self, grade_id, misconceptions=None):
        grade = self.store.get_grade(self.learner_id, grade_id)
        if grade is None:
            raise ToolError(f"unknown grade_id {grade_id}")
        if grade["applied"]:
            raise ToolError("this grade was already applied")
        learner = self.store.get_learner(self.learner_id)
        t = now()
        new_mastery, days = {}, {}
        for s in grade["scores"]:
            st = learner["skills"][s["skill"]]
            st["mastery"] = update_mastery(st["mastery"], st["evidence_count"], s["score"])
            st["evidence_count"] += 1
            st["last_practiced"] = t
            d = review_days(st["mastery"])
            st["next_review"] = t + timedelta(days=d)
            new_mastery[s["skill"]], days[s["skill"]] = round(st["mastery"], 2), d
        skipped = []
        for m in misconceptions or []:
            if m.get("skill") not in IN_SCOPE or not m.get("note"):
                skipped.append(m)
                continue
            existing = next((x for x in learner["misconceptions"]
                             if x["skill"] == m["skill"] and _norm(x["note"]) == _norm(m["note"])), None)
            if existing:
                existing["seen_count"] += 1
                existing["last_seen"] = t
            else:
                learner["misconceptions"].append(
                    {"skill": m["skill"], "note": m["note"], "seen_count": 1, "last_seen": t})
        learner["misconceptions"] = learner["misconceptions"][-30:]
        self.store.save_learner(self.learner_id, learner)
        self.store.update_grade(self.learner_id, grade_id, applied=True)
        out = {"mastery": new_mastery, "next_review_in_days": days}
        if skipped:
            out["skipped_misconceptions"] = skipped
        return out
