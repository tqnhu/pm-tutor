import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Feedback from "../screens/Feedback";
import Practice, { type Saved } from "../screens/Practice";
import { elapsedAt, pauseAt, restartAt, suggestedFor } from "../timer";

const kase = {
  scenario_id: "s1", type: "prioritization", focus_skill: "prio.tradeoffs", difficulty: "medium",
  public: { title: "Q3 backlog at Ledgerly", context: "Three requests.", items: [{ id: "a", name: "Single sign-on", detail: "x" }] },
};
const seed = (o: Partial<Saved> = {}) => localStorage.setItem("pm-tutor.practice.me", JSON.stringify({ case: kase, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false, ...o }));
const open = () => render(<Practice kind="prioritization" goList={() => {}} />);
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const press = (name: string) => act(() => { screen.getByRole("button", { name }).click(); });
const timerGroup = () => screen.queryByRole("group", { name: /^Timer,/ });

describe("clock helpers", () => {
  it("caps elapsed time at 30 minutes and pauses at a given moment", () => {
    expect(elapsedAt({ startedAt: 0 }, 99 * 60_000)).toBe(1800);
    expect(pauseAt({ startedAt: 0, elapsed: 10 }, 5_000, true)).toMatchObject({ elapsed: 15, paused: true, auto: true });
    expect(restartAt(7)).toEqual({ startedAt: 7, elapsed: 0, paused: false, auto: false });
  });
  it("suggests a time for each case type", () => {
    expect(["prioritization", "interview", "strategy", "prd", "critique", "metrics", "experiment"].map(suggestedFor)).toEqual([15, 20, 20, 25, 15, 15, 15]);
  });
});

describe("Case timer", () => {
  beforeEach(() => { localStorage.clear(); vi.useFakeTimers({ shouldAdvanceTime: false }); vi.setSystemTime(new Date("2026-12-20T10:00:00Z")); });
  afterEach(() => { vi.useRealTimers(); Object.defineProperty(document, "hidden", { value: false, configurable: true }); });

  it("turns red once past the suggested time, with no message", () => {
    seed({ startedAt: Date.now() - 14 * 60_000 });
    const { container } = open();
    expect(container.querySelector(".tmr.warn")).toBeNull();
    tick(61_000);
    expect(container.querySelector(".tmr.warn")).not.toBeNull();
    expect(screen.queryByText(/over|suggested/i, { selector: "p" })).toBeNull();
  });

  it("pauses itself after two minutes with no activity, and the time stops where you were last active", () => {
    seed();
    open();
    tick(60_000);
    act(() => { window.dispatchEvent(new Event("keydown")); }); // last seen at 1:00
    tick(125_000);
    expect(screen.getByRole("group", { name: /paused automatically/ })).toBeTruthy();
    expect(screen.getByText("1:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Resume timer" })).toBeTruthy();
    press("Resume timer");
    tick(3_000);
    expect(screen.getByText("1:03")).toBeTruthy();
  });

  it("keeps running while you stay active", () => {
    seed();
    open();
    for (let i = 0; i < 6; i++) { tick(60_000); act(() => { window.dispatchEvent(new Event("pointerdown")); }); }
    expect(screen.getByText("6:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Pause timer" })).toBeTruthy();
  });

  it("pauses when the tab is hidden", () => {
    seed();
    open();
    tick(30_000);
    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(screen.getByRole("group", { name: /paused automatically/ })).toBeTruthy();
    expect(screen.getByText("0:30")).toBeTruthy();
  });

  it("pauses where you were last seen when you come back to a clock left running", () => {
    seed({ startedAt: Date.now() - 15 * 60_000 });
    localStorage.setItem("pm-tutor.seen.me", String(Date.now() - 10 * 60_000));
    open();
    expect(screen.getByText("5:00")).toBeTruthy();
    expect(screen.getByRole("group", { name: /paused automatically/ })).toBeTruthy();
  });

  it("stops at 30:00+, and play starts a fresh run from 0:00", () => {
    seed({ startedAt: Date.now() - 29 * 60_000 - 30_000 });
    open();
    for (let i = 0; i < 4; i++) { tick(20_000); act(() => { window.dispatchEvent(new Event("keydown")); }); }
    expect(screen.getByText("30:00+")).toBeTruthy();
    expect(screen.getByRole("group", { name: /stopped at 30 minutes/ })).toBeTruthy();
    tick(60_000);
    expect(screen.getByText("30:00+")).toBeTruthy(); // does not keep counting
    press("Restart timer");
    expect(screen.getByText("0:00")).toBeTruthy();
    tick(4_000);
    expect(screen.getByText("0:04")).toBeTruthy();
  });

  it("no-timer mode leaves only a button to turn it back on, and is remembered", () => {
    seed();
    open();
    tick(30_000);
    press("Turn the timer off");
    expect(timerGroup()).toBeNull();
    expect(screen.queryByText("0:30")).toBeNull();
    tick(5 * 60_000); // nothing pauses or stops
    expect(localStorage.getItem("pm-tutor.notimer.me")).toBe("1");
    expect(screen.getByRole("button", { name: "Turn the timer on" })).toBeTruthy();
    expect(screen.queryByText(/No timer/i)).toBeNull(); // no pill
  });

  it("remembers no-timer mode on the next case, and turning it on starts from 0:00", () => {
    localStorage.setItem("pm-tutor.notimer.me", "1");
    seed();
    open();
    expect(timerGroup()).toBeNull();
    tick(90_000);
    press("Turn the timer on");
    expect(screen.getByText("0:00")).toBeTruthy();
    expect(localStorage.getItem("pm-tutor.notimer.me")).toBeNull();
  });
});

describe("Feedback time line", () => {
  const result = { type: "prioritization" as const, feedback: "Good.", scores: [], answer_key: { top3: ["a"], rationale: "r" } };
  const show = (time: { secs: number; suggestedMin: number; stopped: boolean } | null) =>
    render(<Feedback result={result} items={[]} time={time} onNext={() => {}} onDone={() => {}} />);

  it("says how long it took against the suggestion", () => {
    show({ secs: 708, suggestedMin: 15, stopped: false });
    expect(screen.getByText(/of 15 min suggested/).textContent).toBe("Time 11:48 of 15 min suggested");
  });
  it("says how far over, in red", () => {
    show({ secs: 1360, suggestedMin: 15, stopped: false });
    const p = screen.getByText(/over the 15 min suggested/);
    expect(p.textContent).toBe("Time 22:40 · 7:40 over the 15 min suggested");
    expect(p.className).toContain("over");
  });
  it("says when the timer stopped", () => {
    show({ secs: 1800, suggestedMin: 15, stopped: true });
    expect(screen.getByText(/timer stopped at 30 min/).textContent).toBe("Time 30:00+ · the timer stopped at 30 min");
  });
  it("shows no time line with the timer off", () => {
    show(null);
    expect(screen.queryByText(/^Time /)).toBeNull();
  });
});
