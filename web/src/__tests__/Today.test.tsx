import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Today from "../screens/Today";
import { stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import { progress, sk, skills } from "./fixtures";

const go = { practice: () => {}, interview: () => {}, progress: () => {} };
const interview = [30, 50].map((m, i) => sk(`int.${i}`, `Interview skill ${i}`, "Interview preparation", m, { interview_only: true, evidence: 1 }));
const goal = { goal: { role: "PM", level: "Senior", company_style: "", interview_date: "2027-01-12", days: [0, 1, 2, 3, 4], minutes: 20, focus: "interview" }, days_left: 9, crunch_days: 7 };
const at = (day: number) => new Date(2026, 11, day, 12).toISOString();
const session = (day: number) => ({ id: `s${day}`, at: at(day), type: "prioritization", title: "t", feedback: "f", scores: [] });
const routes = (g: unknown) => ({ "GET /today": { pick: skills[0], due: progress.due, has_goal: true }, "GET /goal": g,
  "GET /skills": { skills: interview }, "GET /history": { sessions: [session(22), session(21), session(18)] } });

describe.each(["phone", "desktop"] as const)("Today on a %s", (screenSize) => {
  it("shows the upcoming interview, how ready you are, and this week's streak", async () => {
    setScreen(screenSize);
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 23, 9));
    stubApi(routes(goal));
    render(<Today go={go} />);
    const card = await screen.findByRole("region", { name: "Your interview" });
    expect(await within(card).findByText("40% ready")).toBeTruthy();
    expect(within(card).getByText("9 days to go")).toBeTruthy();
    // Monday and Tuesday are practised, today not yet: the streak still stands. Friday was last week.
    const week = await screen.findByRole("region", { name: "This week" });
    expect(within(week).getByText("2-day streak")).toBeTruthy();
    expect(within(week).getByRole("listitem", { name: "Monday: practised" })).toBeTruthy();
    expect(within(week).getByRole("listitem", { name: "Friday: not practised" })).toBeTruthy();
    vi.useRealTimers();
  });

  it("invites a goal when there is none", async () => {
    setScreen(screenSize);
    stubApi(routes({ goal: null, days_left: null, crunch_days: 7 }));
    render(<Today go={go} />);
    expect(await screen.findByRole("button", { name: "Set a goal" })).toBeTruthy();
  });
});
