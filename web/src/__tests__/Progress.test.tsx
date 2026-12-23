import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Progress from "../screens/Progress";
import { fail, stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import { progress, skills } from "./fixtures";

const today = (pick = skills[2], has_goal = true) => ({ pick, due: progress.due, has_goal });

describe("Progress", () => {
  it("shows the strongest skill on desktop, without the session and due-review counters", async () => {
    setScreen("desktop");
    stubApi({ "GET /progress": progress, "GET /today": today() });
    render(<Progress goPractice={() => {}} goInterview={() => {}} />);
    expect(await screen.findByText("your strongest skill, at 65%")).toBeTruthy();
    expect(screen.queryByText("sessions in the last 30 days")).toBeNull();
    expect(screen.queryByText("skills due for review")).toBeNull();
  });

  it("leaves the summary tile off a phone", async () => {
    stubApi({ "GET /progress": progress, "GET /today": today() });
    render(<Progress goPractice={() => {}} goInterview={() => {}} />);
    await screen.findByText("Evidence weighting");
    expect(screen.queryByText("your strongest skill, at 65%")).toBeNull();
  });

  it("says Due now once per due skill, and gives last practised and next review for the rest", async () => {
    stubApi({ "GET /progress": progress, "GET /today": today() });
    render(<Progress goPractice={() => {}} goInterview={() => {}} />);
    await screen.findByText("Evidence weighting");
    expect(screen.getAllByText("Due now")).toHaveLength(2);
    expect(screen.queryByText(/Due now\./)).toBeNull();
    const tradeoffs = screen.getAllByText("Trade-offs").map((e) => e.closest("li")).find(Boolean)!;
    expect(within(tradeoffs).getByText("Last practised 2 days ago. Next review in 9 days.")).toBeTruthy();
  });

  it("shows an unmeasured skill as Not measured yet, with no invented percentage", async () => {
    const fresh = { ...skills[3], mastery: 30, evidence: 0, last_practiced: null, next_review: null };
    stubApi({ "GET /progress": { ...progress, skills: [fresh], due: [], strongest: null }, "GET /today": today(fresh) });
    render(<Progress goPractice={() => {}} goInterview={() => {}} />);
    const row = (await screen.findAllByText("Open questions")).map((e) => e.closest("li")).find(Boolean)!;
    expect(within(row).getByText("Not measured yet")).toBeTruthy();
    expect(within(row).queryByText("30%")).toBeNull();
    expect(screen.getByText(/You have not practised this yet/)).toBeTruthy();
    expect(screen.queryByText(/lowest skill/)).toBeNull();
  });

  it("offers today's skill and starts the right kind of practice", async () => {
    stubApi({ "GET /progress": progress, "GET /today": today(skills[3]) }); // a discovery skill
    const goPractice = vi.fn();
    render(<Progress goPractice={goPractice} goInterview={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    expect(goPractice).toHaveBeenCalledWith("interview");
  });

  it("sends an interview skill to Interview prep instead of Practice", async () => {
    stubApi({ "GET /progress": progress, "GET /today": today(skills[5]) });
    const goPractice = vi.fn(), goInterview = vi.fn();
    render(<Progress goPractice={goPractice} goInterview={goInterview} />);
    await userEvent.click(await screen.findByRole("button", { name: "Start" }));
    expect(goInterview).toHaveBeenCalled();
    expect(goPractice).not.toHaveBeenCalled();
  });

  it("hides interview skills until there is a goal or practice, and points to goal setup", async () => {
    const fresh = { ...progress, skills: skills.map((s) => (s.interview_only ? { ...s, evidence: 0, last_practiced: null, next_review: null } : s)) };
    stubApi({ "GET /progress": fresh, "GET /today": today(skills[2], false) });
    render(<Progress goPractice={() => {}} goInterview={() => {}} />);
    await screen.findByText("Evidence weighting");
    expect(screen.queryByText("Answer structure")).toBeNull();
    expect(screen.getByText("Set a goal")).toBeTruthy();
  });

  it("says so plainly for a learner with no history", async () => {
    setScreen("desktop"); // the summary tile is desktop only
    stubApi({ "GET /progress": { ...progress, sessions_30d: 0, due: [], strongest: null }, "GET /today": today() });
    render(<Progress goPractice={() => {}} goInterview={() => {}} />);
    expect(await screen.findByText("None yet")).toBeTruthy();
    expect(screen.getByText("practise a case to find out")).toBeTruthy();
  });

  it("shows the error when progress cannot be loaded", async () => {
    stubApi({ "GET /progress": fail(500, "boom"), "GET /today": today() });
    render(<Progress goPractice={() => {}} goInterview={() => {}} />);
    expect((await screen.findByText(/Could not load progress/)).textContent).toContain("500");
  });
});
