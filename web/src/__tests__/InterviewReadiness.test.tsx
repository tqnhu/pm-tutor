import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { CoachProvider } from "../coach/Coach";
import Interview from "../screens/Interview";
import { stubApi } from "../test-utils";
import { progress, sk } from "./fixtures";

const goal = { goal: { role: "PM", level: "Senior", company_style: "", interview_date: "", days: [0, 1, 2, 3, 4], minutes: 20, focus: "interview" }, days_left: null, crunch_days: 7 };
const skills = [
  sk("int.story_structure", "Answer structure", "Interview preparation", 30, { interview_only: true, evidence: 0, last_practiced: null }),
  sk("int.specifics", "Concrete specifics", "Interview preparation", 28, { interview_only: true, evidence: 3 }),
];

describe("Interview readiness", () => {
  it("shows an unmeasured skill as Not measured yet with no invented percentage", async () => {
    stubApi({ "GET /progress": { ...progress, skills }, "GET /goal": goal });
    render(<Interview onChange={() => {}} />);
    const row = (await screen.findAllByText("Answer structure")).map((e) => e.closest("li")).find(Boolean)!;
    expect(within(row).getByText("Not measured yet")).toBeTruthy();
    expect(within(row).queryByText("30%")).toBeNull();
  });

});

describe("Interview goal", () => {
  it("removes the goal after one confirmation", async () => {
    const withDate = { goal: { ...goal.goal, interview_date: "2027-01-03" }, days_left: 12, crunch_days: 7 };
    const calls = stubApi({ "GET /progress": { ...progress, skills }, "GET /goal": withDate, "DELETE /goal": { goal: null, days_left: null, crunch_days: 7 } });
    render(<Interview onChange={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    await userEvent.click(await screen.findByRole("button", { name: "Remove this goal" }));
    expect(await screen.findByRole("dialog", { name: /Remove your interview goal/ })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Keep goal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Remove this goal" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove goal" }));
    expect(calls.some((c: { method?: string; path?: string } | string) => JSON.stringify(c).includes("DELETE"))).toBe(true);
  });
});

describe("Interview Ask coach", () => {
  it("has an Ask coach button next to Start mock that opens the coach, even with no goal", async () => {
    stubApi({ "GET /progress": { ...progress, skills }, "GET /goal": { goal: null, days_left: null, crunch_days: 7 }, "GET /coach": { messages: [], asks: 0, phase: "plan" } });
    render(<CoachProvider><Interview onChange={() => {}} /></CoachProvider>);
    await userEvent.click(await screen.findByRole("button", { name: "Ask the coach" }));
    expect(await screen.findByRole("complementary", { name: "Coach" })).toBeTruthy();
  });
});

describe("Interview pinned start button", () => {
  const date = new Date(Date.now() + 12 * 86400000).toISOString().slice(0, 10);
  const withGoal = { goal: { ...goal.goal, interview_date: date }, days_left: 12, crunch_days: 7 };
  it("presents the mock of the chosen kind, with one start button", async () => {
    stubApi({ "GET /progress": { ...progress, skills }, "GET /goal": withGoal });
    render(<Interview onChange={() => {}} />);
    expect(await screen.findByRole("button", { name: "Start mock interview" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Metrics" }));
    expect(screen.getByRole("heading", { name: "Metrics, five questions" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Metrics" }).getAttribute("aria-pressed")).toBe("true");
  });
  it("starts on behavioral when there is no goal", async () => {
    stubApi({ "GET /progress": { ...progress, skills }, "GET /goal": goal });
    render(<Interview onChange={() => {}} />);
    expect(await screen.findByRole("heading", { name: "Behavioral, five questions" })).toBeTruthy();
  });
});
