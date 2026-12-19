"""Skill map, rubrics and the mastery update rule (see the design doc)."""

# Active skill areas: prioritization, discovery, and interview performance.
# Strategy, metrics, execution and communication from the design doc are added
# here when they ship. Skills with the "int." prefix are only practised when the
# learner has an interview goal (see Tools._t_pick_next_activity).
SKILLS = {
    "prio.tradeoffs": "Prioritization: trade-offs",
    "prio.evidence_weighting": "Prioritization: evidence weighting",
    "prio.effort_estimation": "Prioritization: effort and risk",
    "prio.saying_no": "Prioritization: saying no",
    "disc.open_questions": "Discovery: open questions",
    "disc.avoid_leading": "Discovery: avoiding leading questions",
    "disc.follow_up": "Discovery: follow-up",
    "disc.problem_vs_solution": "Discovery: problem vs solution",
    "int.story_structure": "Interview: answer structure",
    "int.specifics": "Interview: concrete specifics",
    "int.product_sense": "Interview: product sense",
    "int.holding_under_pushback": "Interview: handling follow-ups",
}
IN_SCOPE = list(SKILLS)
INITIAL_MASTERY = 0.3

SCENARIO_TYPES = ("prioritization", "interview", "mock_interview")
TYPE_BY_PREFIX = {"prio": "prioritization", "disc": "interview", "int": "mock_interview"}
INTERVIEW_PREFIX = "int."
MOCK_KINDS = ("behavioral", "product_sense", "metrics", "strategy")
CRUNCH_DAYS = 14  # this close to the interview date, practise only interview skills

# skill id -> (what a 5 looks like, what a 1 looks like)
RUBRICS = {
    "prioritization": {
        "prio.tradeoffs": (
            "Names what is left out and what that costs",
            "Ranks with no mention of what is dropped",
        ),
        "prio.evidence_weighting": (
            "Separates volume, source quality and segment; flags weak or anecdotal evidence",
            "Follows the loudest request",
        ),
        "prio.effort_estimation": (
            "Accounts for effort and uncertainty; proposes a cheaper test where unsure",
            "Ignores effort and risk",
        ),
        "prio.saying_no": (
            "Gives the affected stakeholder a reasoned no with an alternative",
            "No plan for who is disappointed",
        ),
    },
    "interview": {
        "disc.open_questions": (
            "Mostly questions that invite stories about past behavior",
            "Mostly yes/no questions",
        ),
        "disc.avoid_leading": (
            "No question suggests the answer or pitches a solution",
            "Several questions embed the learner's own hypothesis",
        ),
        "disc.follow_up": (
            "Digs into specific events, asks what happened next",
            "Moves on after each first answer",
        ),
        "disc.problem_vs_solution": (
            "Summary states the underlying problem, backed by what the persona said",
            "Summary restates the feature the customer asked for",
        ),
    },
}

RUBRICS["mock_interview"] = {
    "int.story_structure": (
        "Clear situation, own action and result; stays on the question and finishes",
        "No structure; the answer wanders or never reaches an outcome",
    ),
    "int.specifics": (
        "Concrete details: numbers, named trade-offs, what the learner personally did",
        "Generalities, and 'we' with no account of their own part",
    ),
    "int.product_sense": (
        "Frames the user and problem before solutions, compares options, picks one with a reason",
        "Jumps to a feature with no user or problem",
    ),
    "int.holding_under_pushback": (
        "Answers each follow-up directly; updates the view with a reason or defends it with evidence",
        "Ignores the follow-up, repeats the first answer, or drops the position with no reason",
    ),
}

MAX_INTERVIEW_QUESTIONS = 10
MAX_MOCK_ANSWERS = 5  # learner answers per mock interview, including the first


def alpha(evidence_count: int) -> float:
    """Learning rate: faster for a sub-skill's first three evidence points."""
    return 0.5 if evidence_count < 3 else 0.25


def update_mastery(mastery: float, evidence_count: int, score: int) -> float:
    x = (score - 1) / 4
    return mastery + alpha(evidence_count) * (x - mastery)


def review_days(mastery: float) -> int:
    return 1 + round(13 * mastery)


def difficulty_for(mastery: float) -> str:
    if mastery < 0.4:
        return "easy"
    if mastery < 0.7:
        return "medium"
    return "hard"
