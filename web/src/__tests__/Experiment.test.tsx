import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import Practice from "../screens/Practice";
import { stubApi } from "../test-utils";

const metrics = [
  { name: "Finished sign-up", role: "main", limit: 1, counts: [3732, 4099], old: 31, new: 34.2, diff: 3.2, low: 2, high: 4.4 },
  { name: "Set up a project", role: "must_not_fall", limit: 1, counts: [1686, 1414], old: 14, new: 11.8, diff: -2.2, low: -3.1, high: -1.4 },
  { name: "Contacted support", role: "must_not_rise", limit: 1, counts: [253, 264], old: 2.1, new: 2.2, diff: 0.1, low: -0.3, high: 0.5 }];
const theCase = { scenario_id: "x1", type: "experiment", focus_skill: "exp.decision", difficulty: "easy",
  public: { title: "Two-field sign-up form", context: "Relay cut its form.", people: "visitors", groups: [12040, 11985], planned: 11500, days: 14, ran: 14, metrics } };
const result = { type: "experiment", feedback: "You held the limit.",
  scores: [{ skill: "exp.decision", name: "A decision that fits the data", score: 5, quote: "Set-ups fell 2.2 points", reason: "Yes.", before: 30, after: 65, next_review_in_days: 6 }],
  answer_key: { decision: "stop", why: "Set-up fell past its limit.", notes: metrics.map((m, i) => ({ metric: m.name, text: `note ${i}`, decides: i === 1 })), strong_points: ["Uses the range"], pitfalls: ["Ships on sign-ups"] } };

describe("Read an experiment", () => {
  beforeEach(() => localStorage.clear());

  it("shows the agreed limits and the results without hinting at the answer", async () => {
    stubApi({ "POST /practice/case": theCase });
    render(<Practice kind="experiment" goList={() => {}} />);
    const table = await screen.findByRole("table", { name: "Results" });
    expect(within(table).getByText("\u22122.2")).toBeTruthy();
    expect(within(table).getByText("\u22123.1 to \u22121.4")).toBeTruthy();
    expect(within(table).getByText("12,040")).toBeTruthy();
    expect(screen.getByText("may fall 1 point at most")).toBeTruthy();
    expect(screen.getByText("11,500 visitors per group")).toBeTruthy();
    expect(screen.queryByText(/This decided it/)).toBeNull();
    expect(screen.queryByRole("img", { name: /Likely range/ })).toBeNull();
  });

  it("needs a decision and both boxes, keeps them after a reload, and sends the decision first", async () => {
    const calls = stubApi({ "POST /practice/case": theCase, "POST /practice/x1/submit": result });
    const { unmount } = render(<Practice kind="experiment" goList={() => {}} />);
    const why = await screen.findByLabelText("Why");
    expect(screen.getByText(/pick a decision and fill in both|pick a decision and fill both/)).toBeTruthy();
    await userEvent.type(why, "Set-ups fell 2.2 points.");
    await userEvent.type(screen.getByLabelText("What you would do next"), "Keep the old form.");
    expect((screen.getByRole("button", { name: "Submit answer" }) as HTMLButtonElement).disabled).toBe(true); // still no decision
    await userEvent.click(screen.getByRole("button", { name: "Ship it" }));
    await userEvent.click(screen.getByRole("button", { name: "Do not ship" })); // changing your mind replaces it
    unmount();
    render(<Practice kind="experiment" goList={() => {}} />);
    expect(screen.getByRole("button", { name: "Do not ship" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Ship it" }).getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    await screen.findByText("You held the limit.");
    expect((calls.find((c) => c.path.endsWith("/submit"))!.body as { answer: string }).answer).toBe(
      "Decision: Do not ship\n\nWhy:\nSet-ups fell 2.2 points.\n\nWhat you would do next:\nKeep the old form.");
    expect(screen.getByRole("img", { name: /Likely range \u22123.1 to \u22121.4 points. Agreed: may fall 1 point at most/ })).toBeTruthy();
    expect(screen.getByText("This decided it.")).toBeTruthy();
    expect(screen.getByText("Uses the range")).toBeTruthy();
  });

  it("labels a split as looked up afterwards", async () => {
    stubApi({ "POST /practice/case": { ...theCase, public: { ...theCase.public, split: [{ name: "Phone", groups: [5000, 5010], counts: [1, 1], old: 30, new: 32, diff: 2, low: 1, high: 3 }] } } });
    render(<Practice kind="experiment" goList={() => {}} />);
    expect(await screen.findByRole("table", { name: "Results by device" })).toBeTruthy();
    expect(screen.getByText("Looked up after the test ended.")).toBeTruthy();
  });
});
