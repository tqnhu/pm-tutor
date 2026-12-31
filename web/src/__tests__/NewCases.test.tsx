import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Practice from "../screens/Practice";
import Mock, { MockFeedback } from "../screens/Mock";
import { boxedAnswer, boxesReady, PRD_FIELDS } from "../screens/Written";
import { fail, stubApi } from "../test-utils";
import { mockScores } from "./fixtures";

/** A part of the case screen: the case itself, or what is asked of the learner. */
const panel = (name = "The case") => within(screen.getByRole("region", { name }));

const base = { scenario_id: "c1", focus_skill: "x", difficulty: "medium" };
const cases = {
  strategy: { ...base, type: "strategy", public: { title: "A free tier from a rival", context: "Churn is 2.1% a month.", question: "Do you respond, and how?" } },
  prd: { ...base, type: "prd", public: { title: "Reminders", request: "Customers keep asking for reminders.", context: "Three tickets mention missed deadlines." } },
  critique: { ...base, type: "critique", public: { title: "A checkout test", intro: "A team tested a new page.", artifact: "B won after 3 days, during a sale." } },
  metrics: { ...base, type: "metrics", public: { title: "Reorder last meal", context: "18% of weekly users order twice.", change: "A one-tap reorder button ships next week." } },
} as const;
const scores = [{ skill: "str.recommendation", name: "Clear recommendation", score: 4, quote: "I would hold the price", reason: "Committed.", before: 30, after: 45, next_review_in_days: 6 }];
const open = (kind: "strategy" | "prd" | "critique" | "metrics") => render(<Practice kind={kind} goList={() => {}} />);

describe("Strategy, PRD and spot-the-flaw cases", () => {
  beforeEach(() => localStorage.clear());

  it("asks the server for the right kind and shows the brief", async () => {
    const calls = stubApi({ "POST /practice/case": cases.strategy });
    open("strategy");
    expect(await screen.findByRole("heading", { name: "A free tier from a rival" })).toBeTruthy();
    expect(calls[0].path).toContain("kind=strategy");
    expect(panel("Your task").getByText("Do you respond, and how?")).toBeTruthy();
    expect(screen.getByText("A clear recommendation")).toBeTruthy(); // what you are scored on
    expect(screen.getByText("Strategy · medium")).toBeTruthy();
  });

  it("needs a few sentences before a strategy answer can be sent, and sends it as written", async () => {
    const calls = stubApi({ "POST /practice/case": cases.strategy, "POST /practice/c1/submit": { type: "strategy", feedback: "A firm recommendation.", scores, answer_key: { strong_points: ["Commits to one option"], pitfalls: ["Lists options only"] } } });
    open("strategy");
    const submit = (await screen.findByRole("button", { name: "Submit answer" })) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const text = "I would hold the price and double down on the agency niche, because the churn is low.";
    await userEvent.type(screen.getByRole("textbox"), text);
    expect(submit.disabled).toBe(false);
    await userEvent.click(submit);
    expect(await screen.findByText("A firm recommendation.")).toBeTruthy();
    expect((calls.find((c) => c.path.endsWith("/submit"))!.body as { answer: string }).answer).toBe(text);
    expect(screen.getByText("What a strong answer contains")).toBeTruthy();
    expect(screen.getByText("Commits to one option")).toBeTruthy();
    expect(screen.getByText("Common weak answers")).toBeTruthy();
  });

  it("PRD: four boxes, all needed, joined in order into one answer", async () => {
    const calls = stubApi({ "POST /practice/case": cases.prd, "POST /practice/c1/submit": { type: "prd", feedback: "Problem first, good.", scores, answer_key: { strong_points: ["Starts from the problem"] } } });
    open("prd");
    await screen.findByRole("heading", { name: "Reminders" });
    expect(panel().getByText(/Customers keep asking for reminders/)).toBeTruthy();
    const boxes = ["Problem", "Goal and success measure", "Non-goals", "Proposed solution"].map((n) => screen.getByLabelText(n) as HTMLTextAreaElement);
    const submit = screen.getByRole("button", { name: "Submit answer" }) as HTMLButtonElement;
    const fill = ["Agency leads miss deadlines.", "Cut missed deadlines by 20% in Q2.", "No SMS, no recurring rules.", "Email reminders a day before."];
    for (let i = 0; i < 3; i++) await userEvent.type(boxes[i], fill[i]);
    expect(submit.disabled).toBe(true); // the fourth box is still empty
    expect(screen.getByText(/3 of 4 boxes filled/)).toBeTruthy();
    await userEvent.type(boxes[3], fill[3]);
    expect(submit.disabled).toBe(false);
    await userEvent.click(submit);
    await screen.findByText("Problem first, good.");
    expect((calls.find((c) => c.path.endsWith("/submit"))!.body as { answer: string }).answer).toBe(
      "Problem:\nAgency leads miss deadlines.\n\nGoal and success measure:\nCut missed deadlines by 20% in Q2.\n\nNon-goals:\nNo SMS, no recurring rules.\n\nProposed solution:\nEmail reminders a day before.");
  });

  it("metrics: three boxes, all needed, joined in order into one answer", async () => {
    const calls = stubApi({ "POST /practice/case": cases.metrics, "POST /practice/c1/submit": { type: "metrics", feedback: "A clear failure line.", scores, answer_key: { strong_points: ["Counts repeat orders"] } } });
    open("metrics");
    await screen.findByRole("heading", { name: "Reorder last meal" });
    expect(panel().getByText(/one-tap reorder button/)).toBeTruthy();
    const boxes = ["Primary metric", "Guardrail", "What would prove you wrong"].map((n) => screen.getByLabelText(n) as HTMLTextAreaElement);
    const submit = screen.getByRole("button", { name: "Submit answer" }) as HTMLButtonElement;
    const fill = ["Second orders per weekly user.", "Average order value stays above 23.", "No lift after four weeks."];
    for (let i = 0; i < 2; i++) await userEvent.type(boxes[i], fill[i]);
    expect(submit.disabled).toBe(true);
    expect(screen.getByText(/2 of 3 boxes filled/)).toBeTruthy();
    await userEvent.type(boxes[2], fill[2]);
    await userEvent.click(submit);
    await screen.findByText("A clear failure line.");
    expect((calls.find((c) => c.path.endsWith("/submit"))!.body as { answer: string }).answer).toBe(
      "Primary metric:\nSecond orders per weekly user.\n\nGuardrail:\nAverage order value stays above 23.\n\nWhat would prove you wrong:\nNo lift after four weeks.");
  });

  it("PRD draft survives a reload, box by box", async () => {
    stubApi({ "POST /practice/case": cases.prd });
    const { unmount } = open("prd");
    await userEvent.type(await screen.findByLabelText("Non-goals"), "No SMS");
    unmount();
    open("prd");
    expect((screen.getByLabelText("Non-goals") as HTMLTextAreaElement).value).toBe("No SMS");
    expect((screen.getByLabelText("Problem") as HTMLTextAreaElement).value).toBe("");
  });

  it("spot the flaw: shows the material, and the key lists each flaw with why it matters", async () => {
    stubApi({ "POST /practice/case": cases.critique, "POST /practice/c1/submit": { type: "critique", feedback: "Found two.", scores, answer_key: { flaws: [{ flaw: "Ran during a sale", why: "Traffic was unusual" }], fix_ideas: ["Run two full weeks"] } } });
    open("critique");
    await screen.findByRole("region", { name: "The case" });
    expect(panel().getByText((_, el) => el?.tagName === "P" && el.textContent === "B won after 3 days, during a sale.")).toBeTruthy();
    await userEvent.type(screen.getByRole("textbox"), "The test is too short and ran during a sale, so the result may not hold.");
    await userEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText("Ran during a sale")).toBeTruthy();
    expect(screen.getByText("Traffic was unusual")).toBeTruthy();
    expect(screen.getByText("Run two full weeks")).toBeTruthy();
  });

  it("each type keeps its own draft and its own clock", async () => {
    stubApi({ "POST /practice/case": cases.strategy });
    const { unmount } = open("strategy");
    await userEvent.type(await screen.findByRole("textbox"), "My draft");
    unmount();
    expect(localStorage.getItem("pm-tutor.practice.me.strategy")).toContain("My draft");
    expect(localStorage.getItem("pm-tutor.practice.me")).toBeNull();
    expect(localStorage.getItem("pm-tutor.practice.me.prd")).toBeNull();
  });

  it("shows a readable error when the case cannot be written, and can retry", async () => {
    stubApi({ "POST /practice/case": fail(502, "Could not write a sound case just now. Try again in a moment.") });
    open("prd");
    expect((await screen.findByRole("alert")).textContent).toContain("Could not write a sound case");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });
});

describe("PRD helpers", () => {
  it("joins the four boxes with their headings", () => {
    expect(boxedAnswer(PRD_FIELDS, ["a", " b ", "c", "d"])).toBe("Problem:\na\n\nGoal and success measure:\nb\n\nNon-goals:\nc\n\nProposed solution:\nd");
    expect(boxedAnswer(PRD_FIELDS, [])).toContain("Non-goals:\n\n");
  });
  it("is ready only when every box has some substance", () => {
    expect(boxesReady(PRD_FIELDS, ["aaaaaaaaaa", "bbbbbbbbbb", "cccccccccc", "dddddddddd"])).toBe(true);
    expect(boxesReady(PRD_FIELDS, ["aaaaaaaaaa", "bbbbbbbbbb", "cccccccccc", "short"])).toBe(false);
    expect(boxesReady(PRD_FIELDS, [])).toBe(false);
  });
});


describe("Stakeholder pushback", () => {
  beforeEach(() => localStorage.clear());
  const start = { scenario_id: "p1", answers_left: 4, public: { title: "You cut bulk import", stakeholder_name: "Priya", stakeholder_role: "Head of Sales", situation: "Bulk import was cut from the roadmap.", opening_message: "Why was I not asked?" } };
  const replies = ["Acme and Northwind. Why not just do it?", "That is a lot of money.", "Fine, what do I tell them?", ""];
  const routes = () => {
    let n = 0;
    return {
      "POST /pushback": start,
      "POST /mock/p1/answer": () => { n++; return { done: n >= 4, interviewer: replies[n - 1], answers_left: 4 - n }; },
      "POST /mock/p1/finish": { kind: "pushback", feedback: "You listened first.", transcript: [{ q: "Why was I not asked?", a: "You are right, I should have asked." }], scores: mockScores },
    };
  };

  it("runs four replies with the stakeholder's name, then grades", async () => {
    const calls = stubApi(routes());
    const onExit = vi.fn(), onAgain = vi.fn();
    render(<Mock kind="pushback" onExit={onExit} onAgain={onAgain} />);
    expect(await screen.findByText("Why was I not asked?")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "You cut bulk import" })).toBeTruthy();
    expect(screen.getByText("Reply 1 of 4")).toBeTruthy();
    expect(screen.getAllByText("Priya").length).toBeGreaterThan(0);
    for (let i = 0; i < 4; i++) {
      await userEvent.type(screen.getByRole("textbox"), `Reply number ${i + 1}, with a reason.`);
      await userEvent.click(screen.getByRole("button", { name: "Send reply" }));
      if (i < 3) await screen.findByText(`Reply ${i + 2} of 4`); else await screen.findByRole("button", { name: "Get my feedback" });
    }
    expect(screen.getByText("All 4 sent")).toBeTruthy();
    expect(calls.filter((c) => c.path.endsWith("/answer"))).toHaveLength(4);
    expect(localStorage.getItem("pm-tutor.pushback.me")).not.toBeNull();
    expect(localStorage.getItem("pm-tutor.mock.me")).toBeNull(); // kept apart from the interview mocks
    await userEvent.click(screen.getByRole("button", { name: "Get my feedback" }));
    expect(await screen.findByText("You listened first.")).toBeTruthy();
    expect(screen.getByText("1 of 4 replies sent")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Another case" }));
    expect(onAgain).toHaveBeenCalled();
    expect(onExit).not.toHaveBeenCalled();
    expect(localStorage.getItem("pm-tutor.pushback.me")).toBeNull();
  });

  it("Coach opens the coach instead of leaving or starting another", async () => {
    const onDone = vi.fn(), heard = vi.fn();
    window.addEventListener("coach:open", heard);
    render(<MockFeedback r={{ kind: "pushback", feedback: "ok", transcript: [{ q: "q", a: "a" }], scores: mockScores }} onDone={onDone} />);
    await userEvent.click(screen.getByRole("button", { name: "Ask the coach" }));
    window.removeEventListener("coach:open", heard);
    expect(heard).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.queryByText(/Next review/)).toBeNull();
  });

  it("picks up a saved exercise after a reload without writing a new one", async () => {
    const calls = stubApi(routes());
    localStorage.setItem("pm-tutor.pushback.me", JSON.stringify({ sid: "p1", kind: "pushback", role: "Head of Sales", setting: "S.", who: "Priya", title: "You cut bulk import", turns: [{ q: "Why was I not asked?", a: "You are right." }], pending: "Acme and Northwind.", done: false }));
    render(<Mock kind="pushback" onExit={() => {}} />);
    expect(await screen.findByText("Reply 2 of 4")).toBeTruthy();
    expect(calls.filter((c) => c.path.endsWith("/pushback"))).toHaveLength(0);
  });

  it("shows why it could not start", async () => {
    stubApi({ "POST /pushback": fail(502, "Could not write a sound exercise just now. Try again in a moment.") });
    render(<Mock kind="pushback" onExit={() => {}} />);
    expect((await screen.findByRole("alert")).textContent).toContain("sound exercise");
  });
});

describe("Practice list tags", () => {
  it("marks a case in progress with its clock time beside the name", async () => {
    const { default: PracticeHome } = await import("../screens/PracticeHome");
    stubApi({ "GET /learners/me/today": { pick: null, due: [{ kind: "prioritization" }], has_goal: true } });
    localStorage.setItem("pm-tutor.practice.me.strategy", JSON.stringify({ case: { id: "c", type: "strategy", public: {} }, picks: [], why: "", startedAt: 1, elapsed: 370, chat: [], left: 5, summarising: false }));
    render(<PracticeHome onLessons={() => {}} onPick={() => {}} />);
    expect(await screen.findByText(/6:10/)).toBeTruthy();
    expect(await screen.findByText("Due")).toBeTruthy();
  });
});
