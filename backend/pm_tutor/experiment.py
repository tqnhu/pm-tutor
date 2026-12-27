"""Experiment reading: code picks the numbers and the right decision, the model only writes the story.

A model cannot be trusted to keep a results table consistent, and here the table is the whole exercise. So
make_data() draws the counts, decide() applies one written rule to them, and answer_key() explains the result.
The model is told the old version's rates only, so it cannot give away a result it has not seen."""
import math
import random
import re
from statistics import NormalDist

DECISIONS = {"ship": "Ship it", "stop": "Do not ship", "unsure": "Cannot tell yet"}
WRONG_DECISION_MAX = 2  # the most a decision the data does not support can score
SRM_P = 0.001  # below this, a gap between two groups that should be equal is not chance
MARGIN = 0.15  # points every range must keep from a limit, so a rounded table can never look like a tie
MINUS = "\u2212"

# Difficulty -> decision -> patterns. The decision is drawn first, so "always say no" never pays.
PATTERNS: dict[str, dict[str, tuple[str, ...]]] = {
    "easy": {"ship": ("clear_win",), "stop": ("guard_broken", "no_effect"), "unsure": ("too_small",)},
    "medium": {"ship": ("clear_win", "harmless_move"), "stop": ("guard_broken", "no_effect"),
               "unsure": ("too_small", "stopped_early")},
    "hard": {"ship": ("harmless_move", "uneven_win"), "stop": ("guard_broken", "segment_only"),
             "unsure": ("uneven_groups", "stopped_early")},
}

# Drawn by code: left to itself the model wrote four recipe apps in six cases.
SETTINGS = (
    "an online language school", "a hotel booking site", "accounting software for freelancers", "a job board",
    "a second-hand clothes marketplace", "a project tool for small teams", "a news site with paid subscriptions",
    "a clinic's appointment booking service", "a personal budgeting service", "an event ticket shop",
    "customer support software", "a grocery delivery service", "a home energy provider's customer portal",
    "an online pharmacy", "a train ticket seller", "a website builder", "a charity's donation site",
    "a tool for writing and sending invoices", "a course platform for professionals", "a car rental company",
)

SYSTEM = (
    "You write the story around one A/B test for a product manager learning to read experiment results. The numbers "
    "already exist and are added by code; you never see the result. The setting is {setting}, used on "
    "both phones and computers. Invent a realistic product for it and one change that was tested, with half the people on the old version and half on the new one. 'context' is two or three sentences: what "
    "the product is, what changed and why the team tried it. Do not say or hint how the test went, and do not write any "
    "figures or digits anywhere. 'people' is a plural noun for who was counted, such as visitors or accounts. Every "
    "metric is the share of all people in a group who did something, so name it as an action in two to six words, such "
    "as 'Finished sign-up'. 'main_metric' is what the change should raise; about {main} of people on the old version do "
    "it. 'must_not_fall' is a later, valuable action the change could plausibly hurt; about {fall} do it. "
    "'must_not_rise' is something bad the change could plausibly cause; about {rise} do it. The names must fit those "
    "shares. Difficulty: {difficulty}. "
    "Skills being practised: {skills}.\n"
    'JSON: {{"title": str, "context": str, "people": str, "main_metric": str, "must_not_fall": str, "must_not_rise": str}}'
)
CHECK_SYSTEM = (
    "You check the story of an A/B test exercise before a learner sees it. Code has already checked every number and the "
    "answer, so do not judge or recompute them. Set verified to true only if (a) the title and context describe one clear "
    "change to a product and never say or hint how the test turned out, (b) the main metric is something the change should "
    "raise, (c) the metric that must not fall is good for the business and the one that must not rise is bad for it, and "
    "the change could plausibly affect both, and (d) each metric can be read as a share of the people counted. "
    'JSON: {"verified": bool, "notes": str}'
)


# ---- The arithmetic ------------------------------------------------------------------------------------
def difference(counts, groups, confidence=0.95):
    """(difference, low end, high end) between two shares, in percentage points."""
    (a, b), (na, nb) = counts, groups
    p, q = a / na, b / nb
    reach = NormalDist().inv_cdf(0.5 + confidence / 2) * math.sqrt(p * (1 - p) / na + q * (1 - q) / nb)
    return (q - p) * 100, (q - p - reach) * 100, (q - p + reach) * 100


def uneven(groups) -> bool:
    """True when groups meant to be equal differ by more than chance explains."""
    a, b = groups
    return 2 * (1 - NormalDist().cdf(abs(a - b) / math.sqrt(a + b))) < SRM_P


def _harm(m, confidence):
    """The range turned so that up is always bad: how much worse it could be, best case and worst case."""
    _, lo, hi = difference(m["counts"], m["groups"], confidence)
    return (lo, hi) if m["role"] == "must_not_rise" else (-hi, -lo)


def decide(data, confidence=0.95) -> tuple[str, str]:
    """The rule, in order. Returns (decision, reason)."""
    main, *guards = data["metrics"]
    if uneven(data["groups"]):
        return "unsure", "uneven_groups"
    harms = [_harm(g, confidence) for g in guards]
    if any(lo > g["limit"] for (lo, _), g in zip(harms, guards)):
        return "stop", "guard_broken"
    if min(data["groups"]) < 0.95 * data["planned"]:
        return "unsure", "stopped_early"
    _, lo, hi = difference(main["counts"], main["groups"], confidence)
    if hi < main["limit"]:
        return "stop", "no_effect"
    if lo < main["limit"] or any(hi_ > g["limit"] for (_, hi_), g in zip(harms, guards)):
        return "unsure", "too_wide"
    return "ship", "clear_win"


# ---- Drawing a data set --------------------------------------------------------------------------------
def _metric(role, base, lift, groups, limit):
    return {"role": role, "groups": list(groups), "limit": limit,
            "counts": [round(base * groups[0]), round((base + lift) * groups[1])]}


def _draw(pattern, r):
    u = r.uniform
    n = r.randrange(16000, 26000, 10)
    if pattern in ("no_effect", "segment_only"):
        n = r.randrange(50000, 80000, 10)
    elif pattern == "too_small":
        n = r.randrange(900, 1800, 10)
    elif pattern == "stopped_early":
        n = r.randrange(5000, 8000, 10)
    days = r.choice((14, 21, 28))
    planned, ran = n // 100 * 100, days
    if pattern == "stopped_early":
        ran = r.randrange(4, days // 2)
        planned = n * days // ran // 100 * 100
    ratio = u(0.93, 0.955) if pattern == "uneven_groups" else 1 + u(-0.6, 0.6) / math.sqrt(n)
    groups = [n, round(n * ratio)]
    base, fall, rise = u(0.18, 0.40), u(0.10, 0.16), u(0.02, 0.04)
    lift = {"no_effect": u(-0.002, 0.003), "segment_only": 0, "too_small": u(0.008, 0.02),
            "stopped_early": u(0.03, 0.05)}.get(pattern, u(0.026, 0.045))
    fall_lift, rise_lift = u(-0.001, 0.002), u(-0.001, 0.001)
    if pattern == "guard_broken":
        fall_lift = -u(0.024, 0.036)
    if pattern == "harmless_move":
        rise_lift = u(0.004, 0.0055)  # clearly up, and still inside its limit
    main = _metric("main", base, lift, groups, 1.0)
    data = {"pattern": pattern, "groups": groups, "planned": planned, "days": days, "ran": ran}
    if pattern in ("segment_only", "uneven_win"):
        share = u(0.35, 0.5)
        parts = [[round(g * share), g - round(g * share)] for g in groups]
        sizes = [[parts[0][i], parts[1][i]] for i in (0, 1)]
        lifts = (u(0.018, 0.026), -u(0.008, 0.014)) if pattern == "segment_only" else (u(0.055, 0.07), u(0.006, 0.014))
        names = ["Phone", "Desktop"] if r.random() < 0.5 else ["Desktop", "Phone"]
        data["split"] = [{"name": nm, **{k: v for k, v in _metric("main", base + d, li, sz, 1.0).items() if k != "limit"}}
                         for nm, d, li, sz in zip(names, (-0.01, 0.01), lifts, sizes)]
        main["counts"] = [sum(p["counts"][i] for p in data["split"]) for i in (0, 1)]
    data["metrics"] = [main, _metric("must_not_fall", fall, fall_lift, groups, 1.0),
                       _metric("must_not_rise", rise, rise_lift, groups, 1.0)]
    return data


_REASON = {"harmless_move": "clear_win", "uneven_win": "clear_win", "segment_only": "no_effect", "too_small": "too_wide"}


def _shown(m) -> dict:
    """The rounded figures a learner sees."""
    d, lo, hi = difference(m["counts"], m["groups"])
    return {"old": round(100 * m["counts"][0] / m["groups"][0], 1), "new": round(100 * m["counts"][1] / m["groups"][1], 1),
            "diff": round(d, 1) + 0.0, "low": round(lo, 1) + 0.0, "high": round(hi, 1) + 0.0}


def _sound(data) -> bool:
    """The pattern came out as meant, with the same answer at 90, 95 and 99% confidence and no near ties."""
    want = _REASON.get(data["pattern"], data["pattern"])
    if any(decide(data, c)[1] != want for c in (0.90, 0.95, 0.99)):
        return False
    for m in data["metrics"]:
        _, lo, hi = difference(m["counts"], m["groups"])
        bar = -m["limit"] if m["role"] == "must_not_fall" else m["limit"]
        if min(abs(lo - bar), abs(hi - bar)) < MARGIN:
            return False
    for m in data["metrics"] + data.get("split", []):
        s = _shown(m)
        if abs((s["new"] - s["old"]) - s["diff"]) > 0.05:  # the table must subtract cleanly
            return False
    main = difference(data["metrics"][0]["counts"], data["groups"])
    if data["pattern"] == "too_small" and not main[1] < -MARGIN:
        return False
    if data["pattern"] in ("stopped_early", "uneven_groups") and not main[1] > 1 + MARGIN:
        return False  # the trap is that the result looks good
    if data["pattern"] == "harmless_move" and not difference(data["metrics"][2]["counts"], data["groups"])[1] > 0.05:
        return False
    if data["pattern"] == "segment_only" and not difference(data["split"][0]["counts"], data["split"][0]["groups"])[1] > 1 + MARGIN / 2:
        return False
    return True


def make_data(difficulty="easy", rng=None, pattern=None) -> dict:
    r = rng or random.Random()
    if pattern is None:
        by_decision = PATTERNS.get(difficulty, PATTERNS["easy"])
        pattern = r.choice(by_decision[r.choice(list(by_decision))])
    for _ in range(5000):
        data = _draw(pattern, r)
        if _sound(data):
            return data
    raise ValueError(f"could not draw a clear {pattern} data set")


# ---- The words around it -------------------------------------------------------------------------------
def prompt_values(data, rng=None) -> dict:
    share = lambda m: f"{round(100 * m['counts'][0] / m['groups'][0])}%"
    return {**dict(zip(("main", "fall", "rise"), map(share, data["metrics"]))),
            "setting": (rng or random).choice(SETTINGS)}


def signed(v) -> str:
    v = round(v, 1)
    return f"{'+' if v > 0 else MINUS if v < 0 else ''}{abs(v):.1f}"


def named(m) -> str:
    return f"\u201c{m['name']}\u201d"


def _notes(data, public, reason) -> list[dict]:
    """One plain sentence per metric, and which one decided it."""
    out = []
    for m, shown in zip(data["metrics"], public["metrics"]):
        _, lo, hi = difference(m["counts"], m["groups"])
        if m["role"] == "main":
            text = ("The whole range is past what was agreed to be worth shipping." if lo >= m["limit"]
                    else "Even the best end of the range is below what was agreed to be worth shipping." if hi < m["limit"]
                    else "The range runs from no gain, or a loss, to a gain worth shipping, so it settles nothing." if lo <= 0
                    else "The low end of the range is below what was agreed to be worth shipping.")
            decides = reason in ("clear_win", "no_effect") or (reason == "too_wide" and lo < m["limit"])
        else:
            best, worst = _harm(m, 0.95)
            text = ("The whole range is past the limit, even at its best end." if best > m["limit"]
                    else "The range reaches past the limit, so harm is not ruled out." if worst > m["limit"]
                    else "It did get worse, but the whole range is inside the limit that was agreed." if best > 0
                    else "No clear harm, and the whole range is inside the limit.")
            decides = (reason == "guard_broken" and best > m["limit"]) or (reason == "too_wide" and worst > m["limit"])
        out.append({"metric": shown["name"], "text": text, "decides": decides})
    return out


def answer_key(data, public) -> dict:
    decision, reason = decide(data)
    main, fall, rise = public["metrics"]
    a, b = (f"{g:,}" for g in data["groups"])
    broken = next((m for m, d in zip(public["metrics"][1:], data["metrics"][1:]) if _harm(d, 0.95)[0] > d["limit"]), fall)
    span = lambda m: f"{signed(m['low'])} to {signed(m['high'])}"
    why = {
        "clear_win": f"{named(main)} rose {signed(main['diff'])} points and the whole range, {span(main)}, is past the "
                     f"bar set before the test. Both limits held and the test ran as planned.",
        "no_effect": f"The test was big enough to answer. {named(main)} moved {signed(main['diff'])} points, and even the "
                     f"best end of the range, {signed(main['high'])}, is below the {signed(main['limit'])} that was worth shipping.",
        "guard_broken": f"{named(main)} went up, but {named(broken)} moved {signed(broken['diff'])} points. "
                        f"The whole range, {span(broken)}, is past the limit agreed before the test.",
        "stopped_early": f"It stopped on day {data['ran']} of {data['days']}, with {min(data['groups']):,} of the "
                         f"{data['planned']:,} {public['people']} planned per group. Early results swing, and stopping while "
                         f"they look good makes a lucky result look real.",
        "too_wide": f"The range for {named(main)} is {span(main)}. That includes both no gain "
                    f"and a gain worth shipping, so the test was too small to answer the question.",
        "uneven_groups": f"The groups should be equal, but they hold {a} and {b} {public['people']}. A gap that big is not "
                         f"chance. Something went wrong in who was counted, so none of the results can be trusted yet.",
    }[reason]
    points = {
        "clear_win": ["Ships, and says the whole likely range is past the agreed bar", "Checks both limits before saying yes",
                      "Says what to watch after launch"],
        "no_effect": ["Does not ship, because even the best end of the range is too small to matter",
                      "Tells 'no useful effect' apart from 'not enough data'", "Moves the team on to a different idea"],
        "guard_broken": [f"Does not ship, because {named(broken)} broke its agreed limit",
                         "Uses the range, not only the difference", "Suggests a changed version to test next"],
        "stopped_early": ["Does not ship on a good-looking early result", "Notices the test ended before the planned size",
                          "Runs the test again to its full planned length"],
        "too_wide": ["Says the test cannot answer the question, rather than calling it a failure",
                     "Uses the width of the range as the reason", "Plans a new test with more people"],
        "uneven_groups": ["Notices that the two groups are not the same size", "Does not trust any metric until that is explained",
                          "Finds the cause, fixes it and runs the test again"],
    }[reason]
    pitfalls = {
        "clear_win": ["Asks for more data when the plan was met"], "no_effect": ["Asks to keep the test running until it wins"],
        "guard_broken": ["Ships because the main metric went up"], "stopped_early": ["Ships because the gain looks large"],
        "too_wide": ["Reads the small gain as a real one", "Calls the idea dead"], "uneven_groups": ["Ships because the gain looks large"],
    }[reason]
    if data["pattern"] == "harmless_move":
        points.append(f"Notices that {named(rise)} went up, and that it stayed inside its limit")
        pitfalls.append("Refuses to ship over a rise the team had already agreed to accept")
    if "split" in data:
        first = data["split"][0]["name"].lower()
        points.append(f"Treats the {first} result as an idea for a new test, because the split was looked up afterwards"
                      if reason == "no_effect" else "Decides on everyone in the test, not on one device looked up afterwards")
        pitfalls.append(f"Ships to {first} on a split nobody planned" if reason == "no_effect" else "Holds back because one device gained less")
    return {"decision": decision, "why": why, "notes": _notes(data, public, reason), "strong_points": points, "pitfalls": pitfalls}


FIELDS = ("title", "context", "people", "main_metric", "must_not_fall", "must_not_rise")


def assemble(data, raw: dict) -> tuple[dict, dict]:
    """Join the model's words to the numbers. Raises ValueError when the words are missing or carry figures."""
    words = {f: str(raw.get(f, "") or "").strip() for f in FIELDS}
    missing = [f for f in FIELDS if not words[f]]
    if missing:
        raise ValueError("every field is required, missing: " + ", ".join(missing))
    if any(re.search(r"[\d%]", w) for w in words.values()):
        raise ValueError("write no digits or percentages: the numbers are added by code")
    names = [words["main_metric"], words["must_not_fall"], words["must_not_rise"]]
    if len({n.casefold() for n in names}) != 3 or any(len(n) > 60 for n in names) or len(words["people"]) > 24:
        raise ValueError("the three metrics need different, short names, and 'people' must be one or two words")
    public = {"title": words["title"], "context": words["context"], "people": words["people"].lower(),
              "groups": data["groups"], "planned": data["planned"], "days": data["days"], "ran": data["ran"],
              "metrics": [{"name": n[:1].upper() + n[1:], "role": m["role"], "limit": m["limit"], "counts": m["counts"], **_shown(m)}
                          for n, m in zip(names, data["metrics"])]}
    if "split" in data:
        public["split"] = [{"name": s["name"], "groups": s["groups"], "counts": s["counts"], **_shown(s)} for s in data["split"]]
    return public, answer_key(data, public)


def problem(public, private) -> str:
    """Recheck a stored case from its own counts. Returns what is wrong, or ''."""
    try:
        data = {"groups": public["groups"], "planned": public["planned"],
                "metrics": [{**m, "groups": public["groups"]} for m in public["metrics"]]}
        if [m["role"] for m in data["metrics"]] != ["main", "must_not_fall", "must_not_rise"]:
            return "the metrics are not one main metric and two limits"
        answers = {decide(data, c)[0] for c in (0.90, 0.95, 0.99)}
        if answers != {private["decision"]}:
            return "the answer key does not follow from the numbers"
        for m in [*data["metrics"], *public.get("split", [])]:
            if any(abs(m[k] - v) > 0.051 for k, v in _shown(m).items()):
                return f"the figures shown for {m['name']} do not match its counts"
    except (KeyError, TypeError, ValueError, ZeroDivisionError, AttributeError):
        return "the results table is incomplete"
    return ""


def decision_in(answer: str):
    """The decision the learner picked, read from the first line of the answer, or None."""
    m = re.match(r"\s*decision:[ \t]*([^\n]*)", answer, re.I)
    label = m.group(1).strip().rstrip(".").casefold() if m else ""
    return next((k for k, v in DECISIONS.items() if v.casefold() == label), None)
