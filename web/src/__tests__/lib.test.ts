import { describe, expect, it } from "vitest";
import type { Skill } from "../api";
import { ago, buildPlan, daysFrom, nextReview, parseDay, scoreHeadline, sessionsBetween, shortSkill } from "../lib";

const NOW = new Date(2026, 11, 20, 15, 0); // 20 Dec 2026, mid-afternoon, local time
const at = (days: number) => new Date(2026, 11, 20 + days, 9, 0).toISOString();
const skill = (over: Partial<Skill> = {}): Skill => ({ id: "s", name: "S", group: "g", mastery: 40, due: false, interview_only: false, kind: "prioritization", evidence: 2, last_practiced: at(-2), next_review: at(5), ...over });

describe("daysFrom", () => {
  it("counts whole calendar days, ignoring the time of day", () => {
    expect(daysFrom(at(0), NOW)).toBe(0);
    expect(daysFrom(at(3), NOW)).toBe(3);
    expect(daysFrom(at(-2), NOW)).toBe(-2);
    expect(daysFrom(new Date(2026, 11, 21, 0, 5).toISOString(), NOW)).toBe(1);
  });
});

describe("ago", () => {
  it("words for never, today, yesterday and days", () => {
    expect(ago(null, NOW)).toBe("Not practised yet");
    expect(ago(at(0), NOW)).toBe("Last practised today");
    expect(ago(at(-1), NOW)).toBe("Last practised yesterday");
    expect(ago(at(-7), NOW)).toBe("Last practised 7 days ago");
  });
});

describe("nextReview", () => {
  it("is empty when due, because the Due now dot already says it", () => {
    expect(nextReview(skill({ due: true }), NOW)).toBe("");
    expect(nextReview(skill({ next_review: at(-1) }), NOW)).toBe("");
    expect(nextReview(skill({ next_review: null }), NOW)).toBe("");
  });
  it("counts days ahead, singular and plural", () => {
    expect(nextReview(skill({ next_review: at(1) }), NOW)).toBe("Next review in 1 day.");
    expect(nextReview(skill({ next_review: at(9) }), NOW)).toBe("Next review in 9 days.");
  });
});

describe("buildPlan", () => {
  const int = (id: string, name: string, mastery: number, o: Partial<Skill> = {}) => skill({ id, name, mastery, interview_only: true, kind: "mock", ...o });
  const skills = [
    int("int.story_structure", "Answer structure", 53),
    int("int.specifics", "Concrete specifics", 28, { due: true }),
    int("int.product_sense", "Product sense", 35),
    int("int.holding_under_pushback", "Handling follow-ups", 41, { evidence: 0 }),
  ];
  const date = "2027-01-10"; // 21 days after NOW
  const plan = buildPlan(date, skills, {}, NOW);

  it("runs from today to the interview day, inclusive", () => {
    expect(plan).toHaveLength(22);
    expect(plan[0].today).toBe(true);
    expect(plan.filter((d) => d.today)).toHaveLength(1);
    expect(plan[21].label).toBe("Interview day");
    expect(plan[21].date.getTime()).toBe(parseDay(date).getTime());
  });
  it("eases off the day before", () => {
    expect(plan[20]).toMatchObject({ label: "Light review", kind: "review" });
  });
  it("rests after every three days of work", () => {
    expect([3, 7, 11, 15, 19].map((i) => plan[i].kind)).toEqual(Array(5).fill("rest"));
    expect(plan.filter((d, i) => i < 20 && i % 4 !== 3).every((d) => d.kind !== "rest")).toBe(true);
  });
  it("puts due skills first, then the weakest, with a mock on every third working day", () => {
    expect(plan.slice(0, 7).map((d) => d.label)).toEqual([
      "Concrete specifics", "Mock: Behavioral", "Product sense", "Rest", "Handling follow-ups", "Mock: Product sense", "Answer structure"]);
    expect(plan[0].kind).toBe("skill");
    expect(plan[1].kind).toBe("mock");
  });
  it("says why each day is there", () => {
    expect(plan[0].note).toBe("28% · due now");
    expect(plan[2].note).toBe("35% · weakest first");
    expect(plan[4].note).toBe("41% · not practised yet");
    expect(plan[1].note).toBe("not tried yet");
  });
  it("rotates the mock kind to the ones tried least, and names the weakest area once a kind has been tried", () => {
    const p = buildPlan(date, skills, { behavioral: 3, product_sense: 1, metrics: 0, strategy: 2 }, NOW);
    expect(p.filter((d) => d.kind === "mock").slice(0, 4).map((d) => d.mock)).toEqual(["metrics", "product_sense", "strategy", "behavioral"]);
    const tried = p.filter((d) => d.kind === "mock")[1];
    expect(tried.note).toBe("weakest area: concrete specifics");
  });
  it("lets a skill above 80% drop out, and starts the right mock for a skill day", () => {
    const strong = [...skills, int("int.extra", "Storytelling", 90)];
    expect(buildPlan(date, strong, {}, NOW).some((d) => d.label === "Storytelling")).toBe(false);
    expect(plan[2]).toMatchObject({ label: "Product sense", mock: "product_sense" });
    expect(plan[0].mock).toBe("behavioral");
  });
  it("changes when the scores change, and is otherwise the same every time", () => {
    expect(buildPlan(date, skills, {}, NOW)).toEqual(plan);
    const better = skills.map((s) => (s.id === "int.specifics" ? { ...s, mastery: 70, due: false } : s));
    expect(buildPlan(date, better, {}, NOW)[0].label).toBe("Product sense");
  });
  it("handles an interview today, and a date already past", () => {
    expect(buildPlan("2026-12-20", skills, {}, NOW).map((d) => d.label)).toEqual(["Interview day"]);
    expect(buildPlan("2026-12-01", skills, {}, NOW)).toEqual([]);
  });
  it("falls back to mocks alone with no skills, and to every skill when all are strong", () => {
    const none = buildPlan(date, [], {}, NOW);
    expect(none).toHaveLength(22);
    expect(none.filter((d) => d.kind === "skill")).toHaveLength(0);
    const allStrong = buildPlan(date, skills.map((s) => ({ ...s, mastery: 90, due: false })), {}, NOW);
    expect(allStrong.some((d) => d.kind === "skill")).toBe(true);
  });
});

describe("scoreHeadline", () => {
  it("names the strongest skill and the one to work on", () => {
    expect(scoreHeadline([{ name: "Evidence weighting", score: 4 }, { name: "Saying no", score: 2 }, { name: "Scope", score: 3 }]))
      .toBe("Strongest: evidence weighting. Work on: saying no.");
  });
  it("drops a group prefix and keeps acronyms", () => {
    expect(shortSkill("Interview: Concrete specifics")).toBe("concrete specifics");
    expect(shortSkill("PRD scope")).toBe("PRD scope");
  });
  it("says so when every score is the same, and handles one skill", () => {
    expect(scoreHeadline([{ name: "A", score: 3 }, { name: "B", score: 3 }])).toBe("Even across all 2 skills.");
    expect(scoreHeadline([{ name: "A", score: 3 }])).toBe("A: 3 of 5.");
    expect(scoreHeadline([])).toBe("");
  });
});

describe("practice days", () => {
  it("rests on days the learner cannot practise and counts only the others", () => {
    const now = new Date(2026, 11, 21); // a Monday
    const skills = [{ id: "x", name: "X", group: "g", mastery: 30, due: false, interview_only: true, kind: "mock", evidence: 0, last_practiced: null, next_review: null }] as never;
    const plan = buildPlan("2026-12-28", skills, {}, now, [0, 2, 4]);
    expect(plan.filter((d) => d.label === "Rest").map((d) => d.date.getDay())).toEqual([2, 4, 6]);
    expect(sessionsBetween("2026-12-28", [0, 2, 4], now)).toBe(3);
    expect(sessionsBetween("2026-12-28", [0, 1, 2, 3, 4, 5, 6], now)).toBe(7);
  });
});
