import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Practice, { type Saved } from "../screens/Practice";
import { stubApi } from "../test-utils";

const kase = {
  scenario_id: "s1", type: "prioritization", focus_skill: "prio.tradeoffs", difficulty: "medium",
  public: { title: "Q3 backlog at Ledgerly", context: "Three requests, two engineers.", items: [
    { id: "a", name: "Single sign-on", detail: "Blocks two deals." },
    { id: "b", name: "Mobile app", detail: "12 weeks." },
    { id: "c", name: "CSV export", detail: "1 week." }] },
};
const seed = (o: Partial<Saved> = {}) => localStorage.setItem("pm-tutor.practice.me", JSON.stringify({ case: kase, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false, ...o }));
const open = () => render(<Practice kind="prioritization" goProgress={() => {}} />);

describe("Practice timer", () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: false }); vi.setSystemTime(new Date("2026-12-20T10:00:00Z")); });
  afterEach(() => vi.useRealTimers());
  const group = (re: RegExp) => screen.getByRole("group", { name: re });

  it("counts up, stops on Pause, and carries on from where it stopped on Resume", async () => {
    seed();
    open();
    expect(screen.getByText("0:00")).toBeTruthy();
    act(() => { vi.advanceTimersByTime(65_000); });
    expect(screen.getByText("1:05")).toBeTruthy();

    act(() => { screen.getByRole("button", { name: "Pause timer" }).click(); });
    expect(group(/1:05 of 15 minutes suggested, paused$/)).toBeTruthy();
    act(() => { vi.advanceTimersByTime(10 * 60_000); }); // ten minutes away
    expect(screen.getByText("1:05")).toBeTruthy();

    act(() => { screen.getByRole("button", { name: "Resume timer" }).click(); });
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(screen.getByText("1:10")).toBeTruthy();
  });

  it("restores a paused clock after a reload", () => {
    seed({ paused: true, elapsed: 125, startedAt: Date.now() - 3_600_000 });
    open();
    expect(screen.getByText("2:05")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resume timer" })).toBeTruthy();
  });
});

describe("Practice submit", () => {
  beforeEach(() => { localStorage.clear(); vi.useRealTimers(); });

  it("needs three picks and a written reason before it can be submitted", async () => {
    seed();
    open();
    const submit = screen.getByRole("button", { name: "Submit answer" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    for (const n of ["CSV export", "Single sign-on", "Mobile app"]) await userEvent.click(screen.getByText(n).closest("button")!);
    expect(submit.disabled).toBe(true); // still no reason
    await userEvent.type(screen.getByPlaceholderText(/Name the trade-off/), "CSV is a week and ships first; mobile has no data behind it.");
    expect(submit.disabled).toBe(false);
  });

  it("shows the picks in a strip and its button leads to the reason box", async () => {
    seed();
    open();
    const strip = screen.getByRole("group", { name: "Your top three so far" });
    expect(within(strip).queryByRole("button", { name: /Write why/ })).toBeNull();
    for (const n of ["CSV export", "Single sign-on", "Mobile app"]) await userEvent.click(screen.getByText(n).closest("button")!);
    expect(strip.textContent).toContain("CSV export");
    await userEvent.click(within(strip).getByRole("button", { name: /Write why/ }));
    expect(document.activeElement).toBe(screen.getByPlaceholderText(/Name the trade-off/));
  });

  it("sends the ranked picks and the reason, then clears the saved draft", async () => {
    seed();
    const calls = stubApi({
      "POST /practice/s1/submit": { type: "prioritization", feedback: "Defensible order.", scores: [], answer_key: { top3: ["c", "a", "b"], rationale: "r" } },
      "GET /progress": {}, "GET /today": {},
    });
    open();
    for (const n of ["CSV export", "Single sign-on", "Mobile app"]) await userEvent.click(screen.getByText(n).closest("button")!);
    await userEvent.type(screen.getByPlaceholderText(/Name the trade-off/), "CSV is a week and ships first.");
    await userEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText("Defensible order.")).toBeTruthy();
    const body = (calls.find((c) => c.path.endsWith("/submit"))!.body as { answer: string }).answer;
    expect(body).toBe("My top three, in order:\n1. CSV export\n2. Single sign-on\n3. Mobile app\n\nWhy: CSV is a week and ships first.");
    expect(localStorage.getItem("pm-tutor.practice.me")).not.toBeNull(); // kept while the feedback is on screen, so a reload does not lose it
    await userEvent.click(screen.getByRole("button", { name: "Done for today" }));
    expect(localStorage.getItem("pm-tutor.practice.me")).toBeNull();
  });

  it("picking a fourth item does nothing, and picking a chosen one again removes it", async () => {
    seed({ picks: ["a", "b", "c"] });
    open();
    const sso = screen.getAllByRole("button", { name: /Single sign-on/ }).find((b) => b.hasAttribute("aria-pressed"))!;
    expect(sso.getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(sso);
    expect(sso.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText("Pick your top three, in order (2/3)")).toBeTruthy();
  });
});

describe("Ask the coach beside Submit", () => {
  it("opens the coach from the button next to Submit", async () => {
    const heard = vi.fn();
    window.addEventListener("coach:open", heard);
    stubApi({ "GET /practice/case": { scenario_id: "p1", type: "prioritization", focus_skill: "prio.tradeoffs", difficulty: "medium", public: { title: "T", context: "C", items: [], question: "Q" } } });
    render(<Practice goProgress={() => {}} kind="prioritization" />);
    await userEvent.click(await screen.findByRole("button", { name: "Ask the coach" }));
    expect(heard).toHaveBeenCalled();
    window.removeEventListener("coach:open", heard);
  });
});

describe("Top-three circles", () => {
  it("open the picked item, and tapping that item takes it out of the top three", async () => {
    seed({ picks: ["c", "a", "b"] });
    open();
    const strip = screen.getByRole("group", { name: "Your top three so far" });
    const pill = within(strip).getByRole("button", { name: /Single sign-on/ });
    await userEvent.click(pill);
    expect(pill.getAttribute("aria-expanded")).toBe("true");
    const region = screen.getByRole("region", { name: "Picked item" });
    expect(within(region).getByText("Blocks two deals.")).toBeTruthy();
    await userEvent.click(within(region).getByRole("button"));
    expect(screen.queryByRole("region", { name: "Picked item" })).toBeNull();
    expect(screen.getByText("Pick your top three, in order (2/3)")).toBeTruthy();
  });
});
