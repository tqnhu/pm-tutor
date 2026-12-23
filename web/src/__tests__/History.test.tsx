import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import History from "../screens/History";
import { fail, stubApi } from "../test-utils";

const rowsOf = () => screen.getAllByRole("button").filter((b) => b.hasAttribute("aria-expanded"));
const sessions = [
  { id: "g1", at: "2026-12-20T10:00:00Z", type: "mock_interview", title: "Mock interview: behavioral", feedback: "Clear decision. Add the result.",
    scores: [{ skill: "int.specifics", name: "Concrete specifics", score: 2, quote: "the usage data and the cost", reason: "Data without a result." },
             { skill: "int.story_structure", name: "Answer structure", score: 4, quote: "so I cut it", reason: "Clear." }] },
  { id: "g2", at: "2026-12-18T10:00:00Z", type: "prioritization", title: "Q3 backlog at Ledgerly", feedback: "Defensible order.", scores: [{ skill: "prio.tradeoffs", name: "Trade-offs", score: 4, quote: "I left SSO out", reason: "Named." }] },
];

describe("History labels", () => {
  it("names every case type instead of showing its id", async () => {
    const types = ["strategy", "prd", "critique", "pushback"];
    stubApi({ "GET /history": { sessions: types.map((t, i) => ({ id: `x${i}`, at: "2026-12-1" + i + "T10:00:00Z", type: t, title: `T${i}`, feedback: "f", scores: [] })) } });
    render(<History />);
    const rows = await screen.findAllByRole("button");
    expect(rows.map((r) => r.textContent).join("|")).toMatch(/Strategy.*Write a PRD.*Spot the flaw.*Stakeholder pushback/);
    for (const t of types.slice(0, 3)) expect(rows.some((r) => r.textContent?.includes(t))).toBe(false);
  });
});

describe("History", () => {
  it("lists sessions newest first with their average score", async () => {
    stubApi({ "GET /history": { sessions } });
    render(<History />);
    const rows = await screen.findAllByRole("button", { expanded: false });
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("Mock interview: behavioral");
    expect(rows[0].textContent).toContain("Concrete specifics 2 / 5");
    expect(rows[0].textContent).toContain("Answer structure 4 / 5");
    expect(rows[1].textContent).toContain("Trade-offs 4 / 5");
    expect(rows[0].textContent).toContain("Mock interview");
  });

  it("opens one session to show feedback, scores and the quoted words, and closes it again", async () => {
    stubApi({ "GET /history": { sessions } });
    render(<History />);
    await screen.findAllByRole("button", { expanded: false });
    const first = rowsOf()[0];
    expect(screen.queryByText("Clear decision. Add the result.")).toBeNull();
    await userEvent.click(first);
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Clear decision. Add the result.")).toBeTruthy();
    expect(screen.getByText("2 of 5")).toBeTruthy();
    expect(screen.getByText("the usage data and the cost").tagName).toBe("Q");
    await userEvent.click(first);
    expect(screen.queryByText("Clear decision. Add the result.")).toBeNull();
  });

  it("only one session is open at a time", async () => {
    stubApi({ "GET /history": { sessions } });
    render(<History />);
    await screen.findAllByRole("button", { expanded: false });
    const [a, b] = rowsOf();
    await userEvent.click(a);
    await userEvent.click(b);
    expect(a.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByText("Defensible order.")).toBeTruthy();
    expect(screen.queryByText("Clear decision. Add the result.")).toBeNull();
  });

  it("groups by week, and filters mock interviews from practice", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-12-21T12:00:00Z").getTime());
    const old = { id: "g0", at: "2026-12-02T10:00:00Z", type: "strategy", title: "Pricing a free tier", feedback: "ok", scores: [{ skill: "s", name: "Framing", score: 3, quote: "q", reason: "r" }] };
    stubApi({ "GET /history": { sessions: [...sessions, old] } });
    render(<History />);
    await screen.findAllByRole("button", { expanded: false });
    expect(screen.getByText("Earlier")).toBeTruthy();
    expect(rowsOf()).toHaveLength(3);
    await userEvent.click(within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name: "Mock" }));
    expect(rowsOf()).toHaveLength(1);
    expect(rowsOf()[0].textContent).toContain("Mock interview: behavioral");
    await userEvent.click(within(screen.getByRole("group", { name: "Show" })).getByRole("button", { name: "Practice" }));
    expect(rowsOf()).toHaveLength(2);
  });

  it("ends with last week against today for the skills practised in the last 7 days, grouped by practice type", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-12-21T12:00:00Z").getTime());
    const score = (skill: string, name: string, n: number) => ({ skill, name, score: n, quote: "q", reason: "r" });
    const extra = [
      { id: "old", at: "2026-12-02T10:00:00Z", type: "prioritization", title: "Old backlog", feedback: "f", scores: [score("prio.tradeoffs", "Trade-offs", 2), score("prio.saying_no", "Saying no", 5)] },
    ];
    stubApi({ "GET /history": { sessions: [...sessions, ...extra] } });
    render(<History />);
    const summary = await screen.findByRole("region", { name: "Skill summary" });
    expect(within(summary).getByRole("img", { name: "Change in Trade-offs: 2 last week, 4 today, out of 5" })).toBeTruthy();
    expect(within(summary).getByRole("img", { name: "Change in Answer structure: 4 of 5 today, first time" })).toBeTruthy();
    expect(within(summary).queryByText("Saying no")).toBeNull(); // not practised in the last 7 days
    expect(summary.textContent).toMatch(/Prioritization.*Trade-offs.*Mock interview.*Concrete specifics/);
  });

  it("counts retake attempts in the summary", async () => {
    vi.spyOn(Date, "now").mockReturnValue(new Date("2026-12-21T12:00:00Z").getTime());
    const retaken = { ...sessions[1], at: "2026-12-20T10:00:00Z", attempts: [
      { no: 1, id: "a", at: "2026-12-01T10:00:00Z", avg: 1, scores: { "prio.tradeoffs": 1 }, detail: true },
      { no: 2, id: "b", at: "2026-12-20T10:00:00Z", avg: 4, scores: { "prio.tradeoffs": 4 }, detail: true }] };
    stubApi({ "GET /history": { sessions: [retaken] } });
    render(<History />);
    expect(await screen.findByRole("img", { name: "Change in Trade-offs: 1 last week, 4 today, out of 5" })).toBeTruthy();
  });

  it("has an empty state", async () => {
    stubApi({ "GET /history": { sessions: [] } });
    render(<History />);
    expect(await screen.findByText("Nothing here yet")).toBeTruthy();
  });

  it("shows the error when history cannot be loaded", async () => {
    stubApi({ "GET /history": fail(500, "boom") });
    render(<History />);
    expect((await screen.findByText(/Could not load history/)).textContent).toContain("500");
  });
});
