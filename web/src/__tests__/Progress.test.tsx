import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import Progress from "../screens/Progress";
import { fail, stubApi } from "../test-utils";
import { progress, skills } from "./fixtures";

const today = (pick = skills[2], has_goal = true) => ({ pick, due: progress.due, has_goal });

describe("Progress", () => {
  it("has no summary tiles or today's pick", async () => {
    stubApi({ "GET /progress": progress, "GET /today": today() });
    render(<Progress goInterview={() => {}} />);
    await screen.findByText("Evidence weighting");
    expect(screen.queryByText(/strongest skill/)).toBeNull();
    expect(screen.queryByText(/10 minutes/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });

  it("says Due now once per due skill, and gives last practised and next review for the rest", async () => {
    stubApi({ "GET /progress": progress, "GET /today": today() });
    render(<Progress goInterview={() => {}} />);
    await screen.findByText("Evidence weighting");
    expect(screen.getAllByText("Due now")).toHaveLength(2);
    expect(screen.queryByText(/Due now\./)).toBeNull();
    const tradeoffs = screen.getAllByText("Trade-offs").map((e) => e.closest("li")).find(Boolean)!;
    expect(within(tradeoffs).getByText("Last practised 2 days ago. Next review in 9 days.")).toBeTruthy();
  });

  it("shows an unmeasured skill as Not measured yet, with no invented percentage", async () => {
    const fresh = { ...skills[3], mastery: 30, evidence: 0, last_practiced: null, next_review: null };
    stubApi({ "GET /progress": { ...progress, skills: [fresh], due: [], strongest: null }, "GET /today": today(fresh) });
    render(<Progress goInterview={() => {}} />);
    const row = (await screen.findAllByText("Open questions")).map((e) => e.closest("li")).find(Boolean)!;
    expect(within(row).getByText("Not measured yet")).toBeTruthy();
    expect(within(row).queryByText("30%")).toBeNull();
  });

  it("hides interview skills until there is a goal or practice, and points to goal setup", async () => {
    const fresh = { ...progress, skills: skills.map((s) => (s.interview_only ? { ...s, evidence: 0, last_practiced: null, next_review: null } : s)) };
    stubApi({ "GET /progress": fresh, "GET /today": today(skills[2], false) });
    render(<Progress goInterview={() => {}} />);
    await screen.findByText("Evidence weighting");
    expect(screen.queryByText("Answer structure")).toBeNull();
    expect(screen.getByText("Set a goal")).toBeTruthy();
  });

  it("shows the error when progress cannot be loaded", async () => {
    stubApi({ "GET /progress": fail(500, "boom"), "GET /today": today() });
    render(<Progress goInterview={() => {}} />);
    expect((await screen.findByText(/Could not load progress/)).textContent).toContain("500");
  });
});
