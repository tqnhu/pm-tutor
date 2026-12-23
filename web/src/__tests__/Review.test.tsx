import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { movement, period, planned, practiceDays } from "../review";
import Review from "../screens/Review";
import { setScreen } from "../test-screen";
import { stubApi } from "../test-utils";
import { progress, sk } from "./fixtures";

const NOW = new Date(2026, 11, 23, 9); // a Wednesday
const at = (month: number, day: number) => new Date(2026, month, day, 12).toISOString();
const try_ = (month: number, day: number, score: number, first = true, skill = "prio.tradeoffs", type = "prioritization") =>
  ({ at: at(month, day), type, first, scores: { [skill]: score } });

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(NOW); });
afterEach(() => { vi.useRealTimers(); });

describe("the review rules", () => {
  it("compares a week's first attempts with the last three before it", () => {
    const items = [try_(10, 1, 1), try_(11, 1, 3), try_(11, 2, 3), try_(11, 3, 3), try_(11, 21, 4), try_(11, 22, 5, false),
      try_(11, 4, 4, true, "met.guardrail"), try_(11, 22, 2, true, "met.guardrail"),
      try_(11, 4, 3, true, "prd.non_goals"), try_(11, 22, 3, true, "prd.non_goals"), try_(11, 22, 5, true, "str.what_not")];
    const { improved, slipped } = movement(items, period("week", 0));
    // The retake's 5 is ignored, as is the oldest score; a steady skill and one with no earlier score are not listed.
    expect(improved).toEqual([{ skill: "prio.tradeoffs", before: 3, after: 4, delta: 1, cases: 1 }]);
    expect(slipped).toEqual([{ skill: "met.guardrail", before: 4, after: 2, delta: -2, cases: 1 }]);
  });

  it("counts planned days, leaving out days off and, so far, days to come", () => {
    const days = practiceDays([try_(11, 19, 3), try_(11, 21, 3), try_(11, 22, 3)]); // the 19th is a Saturday
    expect(planned(days, [0, 1, 2, 3, 4], period("week", 0))).toEqual({ done: 2, total: 5 });
    expect(planned(days, [0, 1, 2, 3, 4], period("month", 0), NOW, true)).toEqual({ done: 2, total: 16 });
  });
});

const goal = { goal: { role: "PM", level: "Senior", company_style: "", interview_date: "", days: [0, 1, 2, 3, 4], minutes: 20 }, days_left: null, crunch_days: 7 };
const attempts = [try_(11, 1, 3), try_(11, 21, 4), try_(11, 22, 4, false)];
const skills = [sk("prio.tradeoffs", "Trade-offs", "Prioritization", 65, { next_review: at(11, 25) }),
  sk("disc.open_questions", "Open questions", "Customer discovery", 40, { due: true, next_review: at(11, 22) }),
  sk("str.what_not", "What you would not do", "Strategy", 40, { next_review: at(11, 31) })];
const routes = (items: unknown[] = attempts) => ({ "GET /activity": { attempts: items }, "GET /progress": { ...progress, skills }, "GET /goal": goal });

describe.each(["phone", "desktop"] as const)("the review on a %s", (screenSize) => {
  beforeEach(() => setScreen(screenSize));

  it("shows the week: planned days, what moved and what is due", async () => {
    const onPractise = vi.fn();
    stubApi(routes());
    render(<Review onBack={() => {}} onPractise={onPractise} />);
    expect(await screen.findByText("2 of 5 planned")).toBeTruthy();
    expect(screen.getByText("1 case graded")).toBeTruthy();
    const up = screen.getByRole("region", { name: "Improved" });
    expect(within(up).getByText("Trade-offs")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Slipped" })).toBeNull();
    const due = screen.getByRole("region", { name: "Due" });
    expect(within(due).getByText(/due now/)).toBeTruthy();
    expect(within(due).getByText(/due Friday/)).toBeTruthy();
    expect(within(due).queryByText("What you would not do")).toBeNull(); // eight days away
    await userEvent.click(within(due).getByRole("button", { name: "Review Open questions" }));
    expect(onPractise).toHaveBeenCalledWith(expect.objectContaining({ id: "disc.open_questions" }));
    expect(screen.getByRole("button", { name: "Next week" })).toHaveProperty("disabled", true);
    await userEvent.click(screen.getByRole("button", { name: "Previous week" }));
    expect(screen.queryByRole("region", { name: "Due" })).toBeNull();
    expect(screen.getByText("Nothing graded that week")).toBeTruthy();
  });

  it("shows the month: streaks, the calendar and case types", async () => {
    stubApi(routes());
    render(<Review onBack={() => {}} onPractise={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Month" }));
    expect(screen.getByRole("heading", { name: "Your month" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "This month in numbers" })).getByText("3 of 16")).toBeTruthy();
    expect(screen.getByRole("listitem", { name: "21 December: practised" })).toBeTruthy();
    const types = screen.getByRole("region", { name: "Case types" });
    expect(within(types).getByText("2 cases")).toBeTruthy();
    expect(within(types).getAllByText("Not this month")).toHaveLength(7);
  });

  it("says so when nothing is graded yet", async () => {
    stubApi(routes([]));
    render(<Review onBack={() => {}} onPractise={() => {}} />);
    expect(await screen.findByText("Nothing graded yet this week")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Previous week" })).toHaveProperty("disabled", true);
  });
});
