import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Today from "../screens/Today";
import { forgetTutor, progressOf, savedSession, startSession } from "../tutor";
import { fail, stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import { progress, skills } from "./fixtures";

const reply = (over: object) => ({ action: "suggest", text: "Two short ones.", skills: [], items: [], ...over });
const two = reply({ items: [{ kind: "pushback", why: "Interview on Friday." }, { kind: "metrics", why: "Due for review." }] });
const routes = (tutor: unknown, attempts: object[] = []) => ({ "GET /today": { pick: skills[0], due: progress.due, has_goal: true },
  "GET /goal": { goal: null, days_left: null, crunch_days: 7 }, "GET /skills": { skills }, "GET /activity": { attempts }, "POST /tutor": tutor });
const mount = () => { const go = { practice: vi.fn(), interview: vi.fn(), progress: vi.fn(), review: vi.fn() }; return { go, ...render(<Today go={go} />) }; };
const open = async () => { await userEvent.click(await screen.findByRole("button", { name: "Ask the tutor" })); return screen.getByRole("dialog", { name: "Ask the tutor" }); };
const say = async (box: HTMLElement, text: string) => { await userEvent.type(within(box).getByRole("textbox"), text); await userEvent.click(within(box).getByRole("button", { name: "Send" })); };

beforeEach(() => { forgetTutor(); localStorage.clear(); });

describe.each(["phone", "desktop"] as const)("Ask the tutor on a %s", (size) => {
  beforeEach(() => setScreen(size));

  it("starts a tapped type without calling the model", async () => {
    const calls = stubApi(routes(two));
    const { go } = mount();
    const box = await open();
    await userEvent.click(within(box).getByRole("button", { name: "Write a PRD" }));
    await userEvent.click(within(box).getByRole("button", { name: "Start" }));
    expect(go.practice).toHaveBeenCalledWith("prd");
    expect(calls.some((c) => c.path.includes("/tutor"))).toBe(false);
  });

  it("plans a session, sends earlier turns, and starts the first", async () => {
    let n = 0;
    const calls = stubApi(routes(() => (n++ === 0 ? reply({ action: "ask", text: "How long do you have?" }) : two)));
    const { go } = mount();
    const box = await open();
    await say(box, "interview Friday");
    expect(await within(box).findByText("How long do you have?")).toBeTruthy();
    await say(box, "20 minutes");
    await userEvent.click(await within(box).findByRole("button", { name: "Start the first" }));
    expect(go.practice).toHaveBeenCalledWith("pushback");
    expect((calls.filter((c) => c.path.includes("/tutor"))[1].body as { messages: unknown[] }).messages).toEqual([
      { role: "user", text: "interview Friday" }, { role: "tutor", text: "How long do you have?" }, { role: "user", text: "20 minutes" }]);
  });
});

it("shows what is next once part of the session is graded", async () => {
  startSession(["pushback", "metrics"]);
  stubApi(routes(two, [{ at: new Date(Date.now() + 1000).toISOString(), type: "pushback", first: true, scores: {} }]));
  const { go } = mount();
  const card = await screen.findByRole("region", { name: "Next: Metrics and success" });
  expect(within(card).getByText("Your session · 1 of 2 done")).toBeTruthy();
  await userEvent.click(within(card).getByRole("button", { name: "Start" }));
  expect(go.practice).toHaveBeenCalledWith("metrics");
});

it("counts only what was graded after the plan began", () => {
  const session = { items: ["mock" as const], since: "2026-12-24T10:00:00Z" };
  const at = (t: string) => [{ at: t, type: "mock_interview", first: true, scores: {} }];
  expect(progressOf(session, at("2026-12-24T09:00:00Z")).done).toBe(0);
  expect(progressOf(session, at("2026-12-24T11:00:00+00:00")).done).toBe(1);
});

it("drops the plan the next day", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 24, 22));
  startSession(["pushback", "metrics"]);
  expect(savedSession()).not.toBeNull();
  vi.setSystemTime(new Date(2026, 11, 25, 9));
  expect(savedSession()).toBeNull();
  vi.useRealTimers();
});

it("asks before discarding a draft", async () => {
  localStorage.setItem("pm-tutor.practice.me.prd", JSON.stringify({ case: { scenario_id: "s1", type: "prd", public: {} }, picks: [], why: "", chat: [] }));
  stubApi(routes(two));
  const { go } = mount();
  const box = await open();
  await userEvent.click(within(box).getByRole("button", { name: "Write a PRD" }));
  expect(within(box).getByRole("button", { name: "Continue" })).toBeTruthy();
  await userEvent.click(within(box).getByRole("button", { name: "Discard it and start a new one" }));
  expect(go.practice).not.toHaveBeenCalled();
  await userEvent.click(within(box).getByRole("button", { name: "Discard and start" }));
  expect(go.practice).toHaveBeenCalledWith("prd");
});

it("keeps the message and the types when the tutor cannot answer", async () => {
  stubApi(routes(fail(429, "You have used today's 60 chat messages. They reset tomorrow.")));
  mount();
  const box = await open();
  await say(box, "plan my day");
  expect((await within(box).findByRole("alert")).textContent).toContain("60 chat messages");
  expect((within(box).getByRole("textbox") as HTMLTextAreaElement).value).toBe("plan my day");
  expect(within(box).getByRole("button", { name: "Strategy" })).toBeTruthy();
});
