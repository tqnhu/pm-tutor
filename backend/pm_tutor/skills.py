"""Skill map, rubrics and the mastery update rule (see the design doc)."""

# Active skill areas: prioritization, discovery, and interview performance.
# Execution and communication from the design doc are added here when they ship. Skills with the "int." prefix are only practised when the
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
    "str.recommendation": "Strategy: clear recommendation",
    "str.assumptions": "Strategy: naming assumptions",
    "str.what_not": "Strategy: what you would not do",
    "prd.problem_first": "PRD: problem first",
    "prd.non_goals": "PRD: non-goals",
    "prd.success_measure": "PRD: success measure",
    "crit.finds_flaws": "Critique: finding the real flaws",
    "crit.explains_impact": "Critique: explaining why it matters",
    "crit.proposes_fix": "Critique: proposing a fix",
    "stk.listens_first": "Stakeholders: listening first",
    "stk.holds_with_evidence": "Stakeholders: holding a position with evidence",
    "stk.explicit_tradeoff": "Stakeholders: making the trade-off explicit",
    "met.primary_metric": "Metrics: the metric that matters",
    "met.guardrail": "Metrics: guardrail",
    "met.proof_wrong": "Metrics: what would prove you wrong",
    "exp.decision": "Experiments: a decision that fits the data",
    "exp.certainty": "Experiments: size and certainty",
    "exp.headline": "Experiments: looking past the headline",
}
IN_SCOPE = list(SKILLS)
INITIAL_MASTERY = 0.3

SCENARIO_TYPES = ("prioritization", "interview", "mock_interview", "strategy", "prd", "critique", "pushback", "metrics",
                  "experiment")
TYPE_BY_PREFIX = {"prio": "prioritization", "disc": "interview", "int": "mock_interview",
                  "str": "strategy", "prd": "prd", "crit": "critique", "stk": "pushback", "met": "metrics",
                  "exp": "experiment"}
# The chat tutor only knows how to run these three; the others have their own screens in the web app.
CHAT_PREFIXES = ("prio", "disc", "int")
CHAT_TYPES = ("mock_interview", "pushback")  # scenarios that are a back-and-forth recorded in the transcript
MAX_PUSHBACK_REPLIES = 4
INTERVIEW_PREFIX = "int."
MOCK_KINDS = ("behavioral", "product_sense", "metrics", "strategy")
# Kinds of company a mock can be written for. The keys are what the goal form saves; they name no real company.
COMPANY_STYLES = {
    "Big tech": "a very large technology company: structured questions, products at huge scale, trade-offs "
                "argued with metrics, and work across many teams",
    "Startup": "an early-stage startup: few people, little data and money, speed, and doing work outside the "
               "job description",
    "B2B enterprise": "a company selling software to large businesses: buyers who are not users, sales "
                      "commitments, a few big accounts and long sales cycles",
    "Consumer": "a consumer app company: many individual users, activation and retention, experiments and taste",
}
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

RUBRICS["strategy"] = {
    "str.recommendation": (
        "Opens with one clear recommendation and a reason, and commits to it",
        "Lists considerations and never says what to do",
    ),
    "str.assumptions": (
        "Names the assumptions the recommendation rests on and how each could be checked or could be wrong",
        "States conclusions as fact with no assumptions visible",
    ),
    "str.what_not": (
        "Says what it would deliberately not do and what that costs",
        "Does everything, or never mentions what is given up",
    ),
}
RUBRICS["prd"] = {
    "prd.problem_first": (
        "States who has the problem, what happens today and how we know, before any solution",
        "Starts from the requested feature and never describes the problem",
    ),
    "prd.non_goals": (
        "Lists specific things this version will not do, with a reason",
        "No non-goals, or vague ones such as 'anything else'",
    ),
    "prd.success_measure": (
        "A measurable result with a baseline or target and a date to check it",
        "No measure, or a vanity measure such as 'users like it'",
    ),
}
RUBRICS["metrics"] = {
    "met.primary_metric": (
        "One metric that shows the user behaviour the change should move, with what is counted, for whom and over what time",
        "Several metrics with none first, or a vanity count such as clicks or page views",
    ),
    "met.guardrail": (
        "Names something this change could plausibly make worse and the level at which you would act",
        "No guardrail, or one this change could not affect",
    ),
    "met.proof_wrong": (
        "States in advance a result and a date that would count as failure, and what you would then do",
        "Describes only success, so any result can be read as a win",
    ),
}
RUBRICS["experiment"] = {
    "exp.decision": (
        "Picks the decision the data supports, ties it to what was agreed before the test and names a fitting next step",
        "Picks a decision the data does not support, or gives no reason for it",
    ),
    "exp.certainty": (
        "Says how big the difference is and how sure it is, using the likely range or the size of the test",
        "Quotes a difference as fact, or mentions no figure",
    ),
    "exp.headline": (
        "Checks what the main number hides: the agreed limits, group sizes, run time or an unplanned split",
        "Looks only at the main metric, or trusts a split nobody planned",
    ),
}
RUBRICS["critique"] = {
    "crit.finds_flaws": (
        "Finds most of the real flaws in the material and is not distracted by minor points",
        "Misses the main flaws or lists only surface issues",
    ),
    "crit.explains_impact": (
        "For each flaw explains how it would lead to a wrong decision",
        "Names problems without saying why they matter",
    ),
    "crit.proposes_fix": (
        "Suggests a concrete change or check that would resolve the flaw",
        "No fix, or 'do more research'",
    ),
}
RUBRICS["pushback"] = {
    "stk.listens_first": (
        "Asks about or restates the other person's concern before defending the plan",
        "Defends immediately or dismisses the concern",
    ),
    "stk.holds_with_evidence": (
        "Keeps its position with specific evidence, or changes it for a stated reason",
        "Caves with no reason or repeats the position with no evidence",
    ),
    "stk.explicit_tradeoff": (
        "Says plainly what is gained and given up, and offers an alternative or next step",
        "Never states the cost to the other person",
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
