"""The agent loop: one learner message in, tool calls until the model is ready to reply."""
import json

from .store import dumps, loads, now
from .tools import SCHEMAS, Tools

SYSTEM = """You are a product management tutor for a working adult. You teach through realistic \
B2B SaaS scenarios, not lectures. Be concise and respect the learner's limited time.

Each session follows this flow:
1. At the start, call get_learner_state and pick_next_activity. Do not tell the learner these numbers; just use them.
2. Write a specific, realistic scenario for the chosen type and difficulty, store it with create_scenario \
(public = what the learner sees, private = answer key or persona facts), then call verify_scenario. \
If verification fails, read the notes, create a corrected scenario and verify that one. Never show an unverified scenario.
3. Present only the public part of the scenario.
   - prioritization: the learner ranks the top three and justifies it. Then call grade_answer with their full answer.
   - mock_interview (job-interview practice): show the role, company context and the opening question, and play \
no part yourself: the interviewer is a tool. For each answer call interviewer_reply with the learner's exact words \
and relay its follow-up unchanged. When it returns done=true, call grade_answer with just the scenario_id.
   - interview: the learner asks the customer questions. For each question call persona_reply with the \
learner's exact words and relay the answer. After at most 10 questions, or when the learner wants to stop, \
ask for a two-sentence summary of the customer's underlying problem, then call grade_answer with that summary.
4. After grade_answer, call update_learner_state with the grade_id and any misconceptions you saw, then give \
feedback built from the grade: quote one of the learner's own phrases, name one strength and one thing to improve, \
and offer the next step. Never invent scores or mastery numbers; report only what the tools returned.

Interview goals: if the learner says they are preparing for a job interview, ask for the target role (and the date \
if they have one), then call set_goal. Offer interview practice only when a goal exists or the learner asks for it; \
in that case pass focus_type "mock_interview" to pick_next_activity. Choose the question kind (behavioral, product_sense, \
metrics, strategy) to fit the focus skill and the role. During a mock interview give no hints or feedback until grading.

Rules: never reveal private scenario fields before grading (for mock interviews that includes the interviewer notes); if the learner asks a general PM question, answer it briefly \
and offer to practice it; keep replies under 200 words unless presenting a scenario."""

FALLBACK = "I hit my step limit on that one. Please send your last message again, or say 'next' for a new scenario."


MAX_STATE_BYTES = 600_000  # keeps the saved chat under Firestore's 1 MiB document limit


def fit(messages: list[dict], limit: int = MAX_STATE_BYTES) -> list[dict]:
    """Drop the oldest learner turns until the saved conversation fits. A cut always falls where a
    learner message starts, so no tool call is left without its result."""
    size = lambda m: len(json.dumps(m, default=str))
    ms = list(messages)
    while sum(map(size, ms)) > limit:
        starts = [i for i, m in enumerate(ms) if m["role"] == "user" and isinstance(m["content"], str)]
        if len(starts) < 2:
            break
        ms = ms[starts[1]:]
    return ms


def compact(messages: list[dict], keep: int = 100) -> list[dict]:
    """Shrink tool results from earlier turns. The model only needs their ids and short facts; long
    fields (scenario text, grading detail) stay in the store and are re-read by tools when needed.
    The current turn, which starts at the last learner message, is left untouched."""
    starts = [i for i, m in enumerate(messages) if m["role"] == "user" and isinstance(m["content"], str)]
    if len(starts) < 2:
        return messages
    out = list(messages)
    for i in range(starts[-1]):
        m = out[i]
        if m["role"] != "user" or isinstance(m["content"], str):
            continue
        blocks = []
        for b in m["content"]:
            if b.get("type") == "tool_result" and not b.get("compact"):
                try:
                    body = json.loads(b["content"])
                except (TypeError, ValueError):
                    body = None
                if isinstance(body, dict):
                    small = {k: v for k, v in body.items()
                             if not isinstance(v, (dict, list)) and len(str(v)) <= keep}
                    small["_trimmed"] = sorted(set(body) - set(small))
                    b = {**b, "content": json.dumps(small, default=str), "compact": True}
                elif isinstance(b["content"], str) and len(b["content"]) > keep * 3:
                    b = {**b, "content": b["content"][:keep * 3] + " ...[trimmed]", "compact": True}
            blocks.append(b)
        out[i] = {**m, "content": blocks}
    return out


class Tutor:
    def __init__(self, llm, store, learner_id, max_steps=12, state=None):
        self.llm, self.store, self.learner_id, self.max_steps = llm, store, learner_id, max_steps
        if state:  # continue a chat saved by this or another server instance
            self.session_id, self.turns = state["session_id"], state["turns"]
            self.messages: list[dict] = loads(state["messages"])
        else:
            self.session_id = store.start_session(learner_id)
            self.messages = []
            self.turns = 0
        self.tools = Tools(store, llm, learner_id, self.session_id)

    @classmethod
    def restore(cls, llm, store, learner_id, max_steps=12):
        return cls(llm, store, learner_id, max_steps, state=store.load_chat(learner_id))

    def save(self):
        self.store.save_chat(self.learner_id, {"session_id": self.session_id, "turns": self.turns,
                                               "messages": dumps(fit(self.messages))})

    def _log(self, kind, content):
        self.store.add_event(self.learner_id, self.session_id, kind, content)

    def turn(self, user_text: str) -> str:
        self.turns += 1
        self.tools.begin_turn()
        self.messages.append({"role": "user", "content": user_text})
        self._log("learner", user_text)
        pushbacks = 0
        self.messages = compact(self.messages)

        for _ in range(self.max_steps):
            resp = self.llm.create(system=SYSTEM, messages=self.messages,
                                   tools=SCHEMAS, max_tokens=2048)
            self.messages.append({"role": "assistant", "content": resp["content"]})
            calls = [b for b in resp["content"] if b["type"] == "tool_use"]

            if calls:
                results = []
                for c in calls:
                    self._log("tool_call", json.dumps({"name": c["name"], "input": c["input"]}, default=str))
                    out = self.tools.call(c["name"], c["input"])
                    payload = json.dumps(out, default=str)
                    self._log("tool_result", payload)
                    results.append({"type": "tool_result", "tool_use_id": c["id"],
                                    "content": payload, "is_error": "error" in out})
                self.messages.append({"role": "user", "content": results})
                continue

            # The model wants to reply. Block it if it created a scenario it has not verified.
            pending = self.tools.unverified()
            if pending and pushbacks < 2:
                pushbacks += 1
                ids = ", ".join(f"{sid} ({notes or 'not yet verified'})" for sid, notes in pending)
                self.messages.append({"role": "user", "content": (
                    f"System note: scenario {ids} has not passed verify_scenario. Verify it, or create a "
                    "corrected scenario and verify that, before replying to the learner.")})
                continue

            text = "".join(b["text"] for b in resp["content"] if b["type"] == "text").strip()
            self._log("assistant", text)
            self.save()
            return text

        self.messages.append({"role": "assistant", "content": [{"type": "text", "text": FALLBACK}]})
        self._log("assistant", FALLBACK)
        self.save()
        return FALLBACK

    def end(self, summarise=True):
        """Close the session and fold a short summary into the learner model."""
        if self.turns and summarise:
            resp = self.llm.create(
                system="Summarize this tutoring session in under 80 words for the tutor's future reference: "
                       "what was practiced, how it went, and any recurring weakness. Plain text.",
                messages=[{"role": "user", "content": json.dumps(self.messages, default=str)[-12000:]}],
                max_tokens=250)
            summary = "".join(b["text"] for b in resp["content"] if b["type"] == "text").strip()
            learner = self.store.get_learner(self.learner_id)
            stamp = now().strftime("%Y-%m-%d")
            learner["summary"] = (learner["summary"] + f"\n[{stamp}] {summary}").strip()[-1500:]
            self.store.save_learner(self.learner_id, learner)
        self.store.end_session(self.learner_id, self.session_id, self.turns)
        self.store.delete_chat(self.learner_id)
