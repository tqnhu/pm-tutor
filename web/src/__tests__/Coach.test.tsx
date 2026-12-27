import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { CoachProvider } from "../coach/Coach";
import Interview from "../screens/Interview";
import Practice from "../screens/Practice";
import { fail, stubApi } from "../test-utils";
import { progress } from "./fixtures";

const strategy = { scenario_id: "c1", focus_skill: "x", difficulty: "medium", type: "strategy",
  public: { title: "A free tier from a rival", context: "Churn is 2.1% a month.", question: "Do you respond, and how?" } };
const thread = (o = {}) => ({ messages: [], asks: 0, left_today: 20, locked: null, phase: "case", ...o });
const DRAFT = "I would hold the price and double down on the agency niche.";
const dock = () => screen.getByRole("complementary", { name: "Coach" });

const openPractice = (kind: "strategy" | "interview" = "strategy") =>
  render(<CoachProvider><Practice kind={kind} goList={() => {}} /></CoachProvider>);

describe("Coach dock in Practice", () => {
  beforeEach(() => localStorage.clear());

  it("starts collapsed, opens on demand and loads the saved thread for this case", async () => {
    const calls = stubApi({ "POST /practice/case": strategy, "GET /coach": thread() });
    openPractice();
    await screen.findByRole("heading", { name: "A free tier from a rival" });
    expect(screen.queryByRole("complementary")).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Coach" })); // the dock registers a tick after the heading
    expect(await within(dock()).findByRole("button", { name: "Where do I start?" })).toBeTruthy();
    expect(within(dock()).getByText(/answer key hidden until you submit/)).toBeTruthy();
    expect(calls.find((c) => c.method === "GET" && c.path.includes("/coach"))!.path).toContain("sid=c1");
  });

  it("sends the draft with each question and labels the replies as hint 1 then hint 2", async () => {
    let n = 0;
    const calls = stubApi({ "POST /practice/case": strategy, "GET /coach": thread(),
      "POST /coach": () => { n += 1; return { reply: n === 1 ? "What do you know about churn?" : "Name the assumption.", hint: n === 1 ? 1 : 2, asks: n, left_today: 20 - n, phase: "case" }; } });
    openPractice();
    await userEvent.type(await screen.findByRole("textbox"), DRAFT);
    await userEvent.click(screen.getByRole("button", { name: "Coach" }));
    const box = await within(dock()).findByRole("textbox", { name: "Ask the coach" });
    await userEvent.type(box, "Where do I start?");
    await userEvent.click(within(dock()).getByRole("button", { name: "Ask" }));
    expect(await within(dock()).findByText("What do you know about churn?")).toBeTruthy();
    expect(within(dock()).getByText("Hint 1 of 2")).toBeTruthy();
    await userEvent.type(box, "Still stuck");
    await userEvent.click(within(dock()).getByRole("button", { name: "Ask" }));
    expect(await within(dock()).findByText("Name the assumption.")).toBeTruthy();
    expect(within(dock()).getByText("Hint 2 of 2")).toBeTruthy();
    expect(within(dock()).getByText(/Asked 2 times/)).toBeTruthy();
    const posts = calls.filter((c) => c.method === "POST" && c.path.endsWith("/coach"));
    expect(posts[0].body).toEqual({ text: "Where do I start?", sid: "c1", draft: DRAFT, plan: undefined });
  });

  it("keeps the question and shows the server's message when the daily limit is reached", async () => {
    stubApi({ "POST /practice/case": strategy, "GET /coach": thread({ left_today: 1 }), "POST /coach": fail(429, "You have used today's 20 coach messages. They reset tomorrow.") });
    openPractice();
    await screen.findByRole("heading", { name: "A free tier from a rival" });
    await userEvent.click(screen.getByRole("button", { name: "Coach" }));
    const box = (await within(dock()).findByRole("textbox", { name: "Ask the coach" })) as HTMLInputElement;
    await userEvent.type(box, "One more");
    await userEvent.click(within(dock()).getByRole("button", { name: "Ask" }));
    expect((await within(dock()).findByRole("alert")).textContent).toContain("reset tomorrow");
    await waitFor(() => expect(box.value).toBe("One more"));
  });

  it("is locked during a customer interview: no Coach button, no input, and the reason is shown", async () => {
    const interview = { ...strategy, type: "interview", public: { title: "A customer call", situation: "s", persona_intro: "p" } };
    stubApi({ "POST /practice/case": interview, "GET /coach": thread({ locked: "The coach opens again after your score, so the exercise stays fair." }) });
    openPractice("interview");
    await screen.findByRole("heading", { name: /customer call/i });
    expect(screen.queryByRole("button", { name: "Coach" })).toBeNull();
    act(() => { window.dispatchEvent(new Event("coach:open")); });
    expect(await within(dock()).findByText(/opens again after your score/)).toBeTruthy();
    expect(within(dock()).queryByRole("textbox")).toBeNull();
  });

  it("collapses with the close button and with Escape", async () => {
    stubApi({ "POST /practice/case": strategy, "GET /coach": thread() });
    openPractice();
    await screen.findByRole("heading", { name: "A free tier from a rival" });
    await userEvent.click(screen.getByRole("button", { name: "Coach" }));
    await userEvent.click(within(dock()).getByRole("button", { name: "Collapse the coach" }));
    expect(screen.queryByRole("complementary")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Coach" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("switches to feedback mode after submit and says how often the coach was asked", async () => {
    const scores = [{ skill: "str.recommendation", name: "Clear recommendation", score: 4, quote: "hold the price", reason: "Committed.", before: 30, after: 45, next_review_in_days: 6 }];
    stubApi({ "POST /practice/case": strategy, "GET /coach": (() => { const phase = "case"; return () => ({ ...thread({ phase, asks: 2 }) }); })(),
      "POST /practice/c1/submit": { type: "strategy", feedback: "A firm recommendation.", scores, coach_asks: 2, answer_key: { strong_points: ["Commits to one option"], pitfalls: [] } } });
    openPractice();
    await userEvent.type(await screen.findByRole("textbox"), DRAFT + " The churn is low, so the plan is sound.");
    await userEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText(/You asked the coach 2 times on this case/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Coach/ }));
    expect(await within(dock()).findByText(/your answer, the score and the key/)).toBeTruthy();
    expect(within(dock()).getByRole("button", { name: "Why not higher?" })).toBeTruthy();
  });
});

describe("Coach dock in Interview prep", () => {
  beforeEach(() => localStorage.clear());

  it("sends the plan on screen with each question", async () => {
    const date = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const calls = stubApi({
      "GET /goal": { goal: { role: "Senior PM", level: "", company_style: "", interview_date: date }, days_left: 10, crunch_days: 14 },
      "GET /progress": progress, "GET /coach": thread({ phase: "plan" }),
      "POST /coach": { reply: "Do a short review.", hint: null, asks: 1, left_today: 19, phase: "plan" } });
    render(<CoachProvider><Interview onChange={() => {}} onPractise={() => {}} /></CoachProvider>);
    await screen.findByRole("heading", { name: "10 days to go" });
    await userEvent.click(screen.getByRole("button", { name: "Coach" }));
    await userEvent.click(await within(dock()).findByRole("button", { name: "I only have 15 minutes today" }));
    expect(await within(dock()).findByText("Do a short review.")).toBeTruthy();
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.body).toMatchObject({ text: "I only have 15 minutes today" });
    expect((post.body as { plan: string }).plan).toContain("(today)");
    expect((post.body as { sid?: string }).sid).toBeUndefined();
  });

  it("offers the coach before a goal exists, with a note that there is no plan", async () => {
    const calls = stubApi({ "GET /goal": { goal: null, days_left: null, crunch_days: 14 }, "GET /progress": progress, "GET /coach": thread({ phase: "plan" }),
      "POST /coach": { reply: "Start with a behavioral mock.", hint: null, asks: 1, left_today: 19, phase: "plan" } });
    render(<CoachProvider><Interview onChange={() => {}} onPractise={() => {}} /></CoachProvider>);
    await screen.findByRole("heading", { name: /interview coming up/i });
    await userEvent.click(await screen.findByRole("button", { name: "Coach" }));
    await userEvent.click(await within(dock()).findByRole("button", { name: "Can I skip a mock?" }));
    expect(await within(dock()).findByText("Start with a behavioral mock.")).toBeTruthy();
    expect((calls.find((c) => c.method === "POST")!.body as { plan: string }).plan).toContain("no interview date");
  });
});
