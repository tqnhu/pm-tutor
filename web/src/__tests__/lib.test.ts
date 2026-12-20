import { describe, expect, it } from "vitest";
import type { Skill } from "../api";
import { ago, buildPlan, daysFrom, nextReview, parseDay } from "../lib";

const NOW = new Date(2026, 11, 20, 15, 0); // 20 Dec 2026, mid-afternoon, local time
const at = (days: number) => new Date(2026, 11, 20 + days, 9, 0).toISOString();
const skill = (over: Partial<Skill> = {}): Skill => ({ id: "s", name: "S", group: "g", mastery: 40, due: false, interview_only: false, evidence: 2, last_practiced: at(-2), next_review: at(5), ...over });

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
  const weakest = ["Concrete specifics", "Handling follow-ups", "Product sense", "Answer structure"];
  const date = "2027-01-10"; // 21 days after NOW
  const plan = buildPlan(date, weakest, NOW);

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
  it("alternates mock interviews with the weakest skills first", () => {
    expect(plan.slice(0, 7).map((d) => d.label)).toEqual([
      "Mock interview", "Concrete specifics", "Handling follow-ups", "Rest", "Mock interview", "Product sense", "Answer structure"]);
    expect(plan[0].kind).toBe("mock");
    expect(plan[1].kind).toBe("skill");
  });
  it("is the same every time for the same inputs", () => {
    expect(buildPlan(date, weakest, NOW)).toEqual(plan);
  });
  it("handles an interview today, and a date already past", () => {
    expect(buildPlan("2026-12-20", weakest, NOW).map((d) => d.label)).toEqual(["Interview day"]);
    expect(buildPlan("2026-12-01", weakest, NOW)).toEqual([]);
  });
  it("copes with having no skills to rotate through", () => {
    const p = buildPlan(date, [], NOW);
    expect(p).toHaveLength(22);
    expect(p.every((d) => d.label)).toBe(true);
  });
});
