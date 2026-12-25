import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import History from "../screens/History";
import Practice from "../screens/Practice";
import { fail, stubApi } from "../test-utils";

const pub = { title: "A rival goes free", context: "c", question: "q" };
const first = { scenario_id: "s1", type: "strategy", focus_skill: "str.recommendation", difficulty: "easy", public: pub };
const score = { skill: "str.recommendation", name: "Recommendation", score: 2, quote: "not go free", reason: "r" };
const result = { grade_id: "g1", type: "strategy", feedback: "Clear.", answer_key: {}, scores: [{ ...score, before: 30, after: 40, next_review_in_days: 2 }] };
const ANSWER = "I would not go free and would make the reminders stronger this quarter.";
const comparison = { title: pub.title, model_answer: "Ship a lighter plan and leave the free tier alone.", your_answer: ANSWER,
  differences: [{ skill: "str.tradeoffs", name: "Trade-offs", point: "It says what it will not do.", quote: "leave the free tier alone" }] };

beforeEach(() => localStorage.clear());

async function toFeedback(reply: unknown) {
  const calls = stubApi({ "GET /work": { items: [] }, "POST /practice/case": first, "POST /practice/s1/submit": result, "POST /grades/g1/model-answer": reply });
  render(<Practice kind="strategy" goList={() => {}} />);
  await userEvent.type(await screen.findByRole("textbox"), ANSWER);
  await userEvent.click(screen.getByRole("button", { name: "Submit answer" }));
  await userEvent.click(await screen.findByRole("button", { name: "Compare with a model answer" }));
  return calls;
}

describe("Compare with a model answer", () => {
  it("shows the model answer, your answer and the differences, then goes back to the feedback", async () => {
    await toFeedback(comparison);
    expect(await screen.findByText("It says what it will not do.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Model answer" }).textContent).toContain("Ship a lighter plan");
    await userEvent.click(screen.getByRole("button", { name: "Yours" }));
    expect(screen.getByRole("region", { name: "Your answer" }).textContent).toContain(ANSWER);
    await userEvent.click(screen.getByRole("button", { name: /Feedback/ }));
    expect(screen.getByText("Clear.")).toBeTruthy();
  });

  it("offers another try when writing fails", async () => {
    let n = 0;
    const calls = await toFeedback(() => (n++ ? comparison : fail(502, "Could not write a sound model answer.")));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not write");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("It says what it will not do.")).toBeTruthy();
    expect(calls.filter((c) => c.path.endsWith("/model-answer"))).toHaveLength(2);
  });

  it("does not offer a retry once the daily limit is reached", async () => {
    await toFeedback(fail(429, "You have used today's 10 model answers. They reset tomorrow."));
    expect((await screen.findByRole("alert")).textContent).toContain("reset tomorrow");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("opens a saved one from History", async () => {
    const item = { id: "g1", at: "2026-12-23T10:00:00Z", type: "strategy", title: pub.title, feedback: "f", scores: [score], compared: true };
    stubApi({ "GET /history": { sessions: [item] }, "POST /grades/g1/model-answer": comparison });
    render(<History />);
    await userEvent.click(await screen.findByRole("button", { name: /A rival goes free/ }));
    await userEvent.click(screen.getByRole("button", { name: "See the model answer" }));
    expect(await screen.findByText("It says what it will not do.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /History/ }));
    expect(await screen.findByRole("heading", { name: "History" })).toBeTruthy();
  });
});
