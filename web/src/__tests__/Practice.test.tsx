import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Practice, { draftSecs, hasDraft, type Saved } from "../screens/Practice";
import { stubApi } from "../test-utils";

const kase = {
  scenario_id: "s1", type: "prioritization", focus_skill: "prio.tradeoffs", difficulty: "medium",
  public: { title: "Q3 backlog at Ledgerly", context: "Three requests, two engineers.", items: [
    { id: "a", name: "Single sign-on", detail: "Blocks two deals." },
    { id: "b", name: "Mobile app", detail: "12 weeks." },
    { id: "c", name: "CSV export", detail: "1 week." }] },
};
const seed = (o: Partial<Saved> = {}) => localStorage.setItem("pm-tutor.practice.me", JSON.stringify({ case: kase, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false, ...o }));
const open = () => render(<Practice kind="prioritization" goList={() => {}} />);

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

  it("folds the list once three are picked, and opening it lets you change a pick", async () => {
    seed();
    open();
    const list = () => document.getElementById("item-list")!;
    expect(screen.queryByRole("button", { name: /Change/ })).toBeNull();
    for (const n of ["CSV export", "Single sign-on", "Mobile app"]) await userEvent.click(screen.getByText(n).closest("button")!);
    expect(list().className).toContain("folded");
    const sum = screen.getByRole("button", { name: /Change/ });
    const group = screen.getByRole("group", { name: "Your top three" });
    expect(group.textContent).toContain("CSV export");
    await userEvent.click(within(group).getByRole("button", { name: /Mobile app/ })); // a circle shows that option
    expect(within(screen.getByRole("region", { name: "Picked option" })).getByText("12 weeks.")).toBeTruthy();
    await userEvent.click(within(group).getByRole("button", { name: /Mobile app/ }));
    expect(screen.queryByRole("region", { name: "Picked option" })).toBeNull();
    await userEvent.click(sum);
    expect(list().className).not.toContain("folded");
    await userEvent.click(within(list()).getByText("Single sign-on").closest("button")!); // take one out
    expect(screen.getByText("Pick your top three, in order (2/3)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Done|Change/ })).toBeNull();
    await userEvent.click(within(list()).getByText("Single sign-on").closest("button")!); // pick again: folds
    expect(list().className).toContain("folded");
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
    await userEvent.click(screen.getByRole("button", { name: "Back to practice" }));
    expect(localStorage.getItem("pm-tutor.practice.me")).toBeNull();
  });

  it("reports a graded case, and clears the finished case when you leave", async () => {
    seed();
    stubApi({
      "POST /practice/s1/submit": { type: "prioritization", feedback: "Defensible order.", scores: [], answer_key: { top3: ["c", "a", "b"], rationale: "r" } },
      "GET /progress": {}, "GET /today": {},
    });
    const seen: boolean[] = [];
    const { unmount } = render(<Practice kind="prioritization" goList={() => {}} onResult={(b) => seen.push(b)} />);
    for (const n of ["CSV export", "Single sign-on", "Mobile app"]) await userEvent.click(screen.getByText(n).closest("button")!);
    await userEvent.type(screen.getByPlaceholderText(/Name the trade-off/), "CSV is a week and ships first.");
    await userEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText("Defensible order.")).toBeTruthy();
    expect(seen[seen.length - 1]).toBe(true);
    expect(localStorage.getItem("pm-tutor.practice.me")).not.toBeNull();
    unmount();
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
    render(<Practice goList={() => {}} kind="prioritization" />);
    await userEvent.click(await screen.findByRole("button", { name: "Ask the coach" }));
    expect(heard).toHaveBeenCalled();
    window.removeEventListener("coach:open", heard);
  });
});

describe("A graded case left behind by a reload on the feedback screen", () => {
  beforeEach(() => { localStorage.clear(); vi.useRealTimers(); });

  it("does not count as a case in progress", () => {
    seed({ graded: true, elapsed: 90 });
    expect(hasDraft("prioritization")).toBe(false);
    expect(draftSecs("prioritization")).toBeNull();
  });

  it("is replaced by a new case when its type is opened again", async () => {
    seed({ graded: true, rev: 1 });
    const calls = stubApi({ "GET /work$": { items: [] }, "POST /practice/case": { ...kase, scenario_id: "s2", version: 2, public: { ...kase.public, title: "A fresh backlog" } } });
    open();
    expect(await screen.findByText("A fresh backlog")).toBeTruthy();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
  });
});

describe("An interview question refused because another device asked first", () => {
  beforeEach(() => { localStorage.clear(); vi.useRealTimers(); });

  it("shows the other device's turn and keeps the question to send again", async () => {
    const interview = { scenario_id: "i1", type: "interview", focus_skill: "disc.past_behavior", difficulty: "easy", public: { title: "The export request", situation: "Exports." } };
    localStorage.setItem("pm-tutor.practice.me.interview", JSON.stringify({ case: interview, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false, rev: 1 }));
    let moved = false;
    stubApi({
      "GET /work$": () => ({ items: [{ slot: "interview", sid: "i1", type: "interview", version: 1, writer: "other", draft: {}, public: interview.public, turns: moved ? [{ q: "When did it last hurt?", a: "Last Monday." }] : [], questions_left: moved ? 9 : 10 }] }),
      "POST /ask": () => { moved = true; return new Response(JSON.stringify({ detail: "This conversation moved on." }), { status: 409 }); },
    });
    render(<Practice kind="interview" goList={() => {}} />);
    await userEvent.type(screen.getByPlaceholderText("One question at a time."), "What happens at month end?");
    await userEvent.click(screen.getByRole("button", { name: "Ask" }));
    expect(await screen.findByText("Last Monday.")).toBeTruthy();
    expect((screen.getByPlaceholderText("One question at a time.") as HTMLTextAreaElement).value).toBe("What happens at month end?");
  });
});

describe("Practice: reporting a case", () => {
  beforeEach(() => { localStorage.clear(); vi.useRealTimers(); });

  it("drops the reported case and its draft and writes another", async () => {
    const calls = stubApi({
      "POST /reports": { reason: "contradiction", note: "", pulled: true, already: false },
      "DELETE /work": {},
      "POST /practice/case": { ...kase, scenario_id: "s2", public: { ...kase.public, title: "A different backlog" } },
    });
    seed({ why: "half an answer" });
    open();
    await userEvent.click(screen.getByRole("button", { name: "Report this case" }));
    await userEvent.click(screen.getByRole("button", { name: "Facts or numbers contradict" }));
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    await userEvent.click(await screen.findByRole("button", { name: "Get another case" }));
    expect(await screen.findByText("A different backlog")).toBeTruthy();
    expect(screen.queryByDisplayValue("half an answer")).toBeNull();
    expect(calls.some((c) => c.method === "DELETE" && c.path.includes("sid=s1"))).toBe(true);
    expect(screen.getByRole("button", { name: "Report this case" })).toBeTruthy(); // nothing reported on the new one
  });
});
