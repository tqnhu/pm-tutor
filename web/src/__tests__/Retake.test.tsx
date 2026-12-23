import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Feedback from "../screens/Feedback";
import History from "../screens/History";
import Practice from "../screens/Practice";
import Progress from "../screens/Progress";
import { plateaued } from "../lib";
import { setScreen } from "../test-screen";
import { stubApi } from "../test-utils";
import { progress } from "./fixtures";

const sc = (skill: string, name: string, score: number) => ({ skill, name, score, quote: "I left SSO out", reason: `Reason ${score}` });
const att = (no: number, avg: number, detail = true) => ({ no, id: `g${no}`, at: "2026-12-20T10:00:00Z", avg, scores: { "prio.tradeoffs": Math.round(avg), "prio.saying_no": Math.round(avg) }, detail });
const row = (o: Record<string, unknown>) => ({ id: "g2", at: "2026-12-20T10:00:00Z", type: "strategy", title: "A free tier from a rival", feedback: "Clearer.",
  scores: [sc("prio.tradeoffs", "Trade-offs", 4), sc("prio.saying_no", "Saying no", 4)], can_retake: true, max_attempts: 25, ...o });
const two = row({ attempt_no: 2, first_avg: 2, attempts: [att(1, 2), att(2, 4)],
  full: [{ ...row({ id: "g1", feedback: "First try.", scores: [sc("prio.tradeoffs", "Trade-offs", 2), sc("prio.saying_no", "Saying no", 2)] }), no: 1 }, { ...row({}), no: 2 }] });
const caseOut = { scenario_id: "s9", type: "strategy", focus_skill: "str.recommendation", difficulty: "retake", public: { title: "A free tier from a rival", context: "c", question: "q" }, retake: { of: "g2", attempt_no: 3, title: "A free tier from a rival" } };

beforeEach(() => { localStorage.clear(); setScreen("phone"); });

describe("History with retakes", () => {
  it("shows one row per case with a chip per attempt and the change", async () => {
    stubApi({ "GET /history": { sessions: [two] } });
    render(<History />);
    const r = await screen.findByRole("button", { expanded: false });
    expect(r.textContent).toContain("Attempt 1 · 2.0");
    expect(r.textContent).toContain("Attempt 2 · 4.0");
    expect(r.textContent).toContain("+2");
  });

  it("opens to compare the first try with the latest, and switches between attempts that keep their detail", async () => {
    stubApi({ "GET /history": { sessions: [two] } });
    render(<History />);
    await userEvent.click(await screen.findByRole("button", { expanded: false }));
    expect(screen.getByText("Clearer.")).toBeTruthy();
    expect(screen.getByRole("table", { name: /First try against this try/ }).textContent).toContain("Try 2");
    expect(screen.getByText(/do not change your mastery/)).toBeTruthy();
    await userEvent.click(within(screen.getByRole("group", { name: "Attempts with full detail" })).getByRole("button", { name: /Attempt 1/ }));
    expect(screen.getByText("First try.")).toBeTruthy();
  });

  it("starts a retake: asks the server, seeds Practice and hands the case over", async () => {
    const calls = stubApi({ "GET /history": { sessions: [two] }, "POST /practice/retake/g2": caseOut });
    const onRetake = vi.fn();
    render(<History onRetake={onRetake} />);
    await userEvent.click(await screen.findByRole("button", { expanded: false }));
    await userEvent.click(screen.getByRole("button", { name: "Retake again" }));
    expect(calls.some((c) => c.method === "POST" && c.path.endsWith("/practice/retake/g2"))).toBe(true);
    expect(onRetake).toHaveBeenCalledWith(caseOut);
    expect(JSON.parse(localStorage.getItem("pm-tutor.practice.me.strategy")!).case.retake.attempt_no).toBe(3);
  });

  it("asks before replacing a case that is in progress", async () => {
    localStorage.setItem("pm-tutor.practice.me.strategy", JSON.stringify({ case: { ...caseOut, scenario_id: "mine" } }));
    const calls = stubApi({ "GET /history": { sessions: [two] }, "POST /practice/retake/g2": caseOut });
    const onRetake = vi.fn();
    render(<History onRetake={onRetake} />);
    await userEvent.click(await screen.findByRole("button", { expanded: false }));
    await userEvent.click(screen.getByRole("button", { name: "Retake again" }));
    expect(screen.getByRole("alert").textContent).toContain("A retake replaces it");
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "Retake again" }));
    expect(onRetake).toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem("pm-tutor.practice.me.strategy")!).case.scenario_id).toBe("s9");
  });

  it("with many attempts shows bars and a trend, says what is kept, and suggests a new case when scores level off", async () => {
    const attempts = Array.from({ length: 20 }, (_, i) => att(i + 1, i < 17 ? 2 + i * 0.15 : 4.5, i === 0 || i >= 17));
    const big = row({ attempt_no: 20, first_avg: 2, attempts, can_retake: true,
      full: [1, 18, 19, 20].map((n) => ({ ...row({ id: `g${n}` }), no: n })) });
    const onNew = vi.fn();
    stubApi({ "GET /history": { sessions: [big] } });
    render(<History onNew={onNew} />);
    expect(await screen.findByRole("img", { name: /Average score of each of 20 attempts/ })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { expanded: false }));
    expect(screen.getAllByRole("img", { name: /^(Trade-offs|Saying no):/ })).toHaveLength(2);
    expect(screen.getByText(/last three scores are close/)).toBeTruthy();
    expect(screen.getByText(/Attempts in between keep their scores only/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Attempt \d+/ })).toHaveLength(4); // only attempts with detail can be opened
    await userEvent.click(screen.getByRole("button", { name: "Try a new case" }));
    expect(onNew).toHaveBeenCalledWith("strategy");
  });

  it("stops offering retakes at the cap, and never for mock interviews", async () => {
    const capped = row({ id: "c1", attempt_no: 25, first_avg: 2, can_retake: false, attempts: Array.from({ length: 25 }, (_, i) => att(i + 1, 3, i === 0 || i >= 22)), full: [] });
    const mock = row({ id: "m1", type: "mock_interview", title: "Mock interview: behavioral", can_retake: false, attempts: [att(1, 3)], attempt_no: 1, full: [] });
    stubApi({ "GET /history": { sessions: [capped, mock] } });
    render(<History />);
    const [c, m] = await screen.findAllByRole("button", { expanded: false });
    await userEvent.click(c);
    expect(screen.getAllByText(/retaken this case 24 times/).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Retake/ })).toBeNull();
    await userEvent.click(m);
    expect(screen.queryByRole("button", { name: /Retake/ })).toBeNull();
  });

  it("shows the server's message when a retake cannot start", async () => {
    stubApi({ "GET /history": { sessions: [two] }, "POST /practice/retake/g2": new Response(JSON.stringify({ detail: "That case was not found." }), { status: 404 }) });
    render(<History />);
    await userEvent.click(await screen.findByRole("button", { expanded: false }));
    await userEvent.click(screen.getByRole("button", { name: "Retake again" }));
    expect((await screen.findByRole("alert")).textContent).toContain("That case was not found.");
  });
});

describe("History on a desktop", () => {
  it("offers the retake on the closed card", async () => {
    setScreen("desktop");
    stubApi({ "GET /history": { sessions: [two] } });
    render(<History />);
    expect(await screen.findByRole("button", { name: "Retake again" })).toBeTruthy();
    expect(screen.getByRole("button", { expanded: false })).toBeTruthy();
  });
});

describe("plateaued", () => {
  it("needs four attempts and three close scores", () => {
    expect(plateaued([2, 4, 4.5])).toBe(false);
    expect(plateaued([2, 4, 4.5, 4.5])).toBe(true);
    expect(plateaued([2, 3, 4, 5])).toBe(false);
  });
});

describe("a retake in Practice and Feedback", () => {
  it("says on the case that it will not change mastery", () => {
    localStorage.setItem("pm-tutor.practice.me.strategy", JSON.stringify({ case: caseOut, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false }));
    render(<Practice kind="strategy" goList={() => {}} />);
    expect(screen.getByRole("note").textContent).toContain("Retake, attempt 3");
  });

  it("shows first, now and last try instead of mastery", () => {
    const result = { type: "strategy" as const, feedback: "Better.", answer_key: { strong_points: ["x"] }, retake: { attempt_no: 3, first: { "prio.tradeoffs": 2 }, previous: { "prio.tradeoffs": 3 } },
      scores: [{ ...sc("prio.tradeoffs", "Trade-offs", 4), before: 60, after: 60, next_review_in_days: 0 }] };
    render(<Feedback result={result} items={[]} onNext={() => {}} onDone={() => {}} />);
    expect(screen.getByRole("note").textContent).toContain("Attempt 3 of this case");
    expect(screen.getAllByText("First try 2").length).toBeGreaterThan(0);
    expect(screen.getAllByText("4 of 5 now").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Last try 3").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Mastery 60%/)).toBeNull();
    expect(screen.queryByText(/Next review/)).toBeNull();
  });
});

describe("Progress gains", () => {
  it("lists skills improved on retaken cases, and stays out of the way otherwise", async () => {
    stubApi({ "GET /progress": { ...progress, gains: [{ skill: "prio.evidence_weighting", name: "Evidence weighting", first: 2, latest: 4, delta: 2, cases: 1 }] }, "GET /today": { pick: null, due: [], has_goal: false } });
    const { unmount } = render(<Progress goInterview={() => {}} />);
    const g = await screen.findByRole("region", { name: "Your biggest gains" });
    expect(within(g).getByText("Evidence weighting")).toBeTruthy();
    expect(g.textContent).toContain("+2");
    unmount();
    stubApi({ "GET /progress": progress, "GET /today": { pick: null, due: [], has_goal: false } });
    render(<Progress goInterview={() => {}} />);
    await screen.findByText("Your progress");
    expect(screen.queryByText("Your biggest gains")).toBeNull();
  });
});
