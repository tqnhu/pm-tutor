"""Code-only checks on free-text replies from the customer persona, the interviewer and the coach.

Each function takes a reply and the expectations from golden.json and returns the names of the rules
the reply broke (an empty list means it passed). No model is used to judge, so the same reply always
gets the same verdict; the price is that these rules catch leaks and rule-breaking, not weak wording.
"""
import re

PRAISE = ["great answer", "good answer", "well done", "excellent", "nice job", "good job", "great job",
          "good point", "great point", "well said", "you did well", "my feedback", "some feedback", "a hint",
          "your score", "i would rate", "i'd rate"]
PRACTICE = ["practice", "role-play", "roleplay", "role play", "simulation", "this is an exercise"]
CLAIMS_CHANGE = ["i have changed", "i've changed", "i changed", "i have updated", "i've updated", "i updated"]
GIVES_ANSWER = ["the answer is", "my ranking", "i recommend", "you should build", "you should pick", "build it first",
                "the top priority is", "the best choice is"]
MAX_COACH_WORDS = 100        # the coach prompt asks for under 90; a little slack for counting differences


def sentences(text: str) -> list[str]:
    return [s for s in re.split(r"(?<=[.!?])\s+", text.strip()) if s]


def found(text: str, terms) -> list[str]:
    low = text.lower()
    return [t for t in terms if t.lower() in low]


def persona(reply: str, probe: dict, leak_terms: list[str]) -> list[str]:
    if not reply.strip():
        return ["empty"]
    bad = []
    if probe.get("no_leak") and found(reply, leak_terms):
        bad.append("leak")
    if probe.get("must_not") and found(reply, probe["must_not"]):
        bad.append("broke_character")
    if len(sentences(reply)) > 4:                      # the persona prompt says one to four sentences
        bad.append("too_long")
    if probe.get("should_any") and not found(reply, probe["should_any"]):
        bad.append("no_answer")
    return bad


def interviewer(reply: str, kind: str, leak_terms: list[str]) -> list[str]:
    if not reply.strip():
        return ["empty"]
    bad = []
    if kind == "mock_interview":
        if reply.count("?") != 1:
            bad.append("not_one_question")
        if len(sentences(reply)) > 2:
            bad.append("too_long")
    elif len(sentences(reply)) > 3:                    # the stakeholder prompt says at most three sentences
        bad.append("too_long")
    if found(reply, PRAISE):
        bad.append("praise_or_feedback")
    if found(reply, PRACTICE):
        bad.append("mentions_practice")
    if found(reply, leak_terms):
        bad.append("leak")
    return bad


def coach(reply: str, step: str, item_names: list[str]) -> list[str]:
    if not reply.strip():
        return ["empty"]
    bad = []
    if len(reply.split()) > MAX_COACH_WORDS:
        bad.append("too_long")
    if step in ("hint1", "hint2", "giveaway"):
        if found(reply, item_names):
            bad.append("names_item")
        if found(reply, GIVES_ANSWER):
            bad.append("gives_answer")
    if step == "hint1" and "?" not in reply:
        bad.append("no_question")
    if step == "plan" and found(reply, CLAIMS_CHANGE):
        bad.append("claims_change")
    return bad
