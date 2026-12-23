import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Mock, { Marked, MockFeedback, ranges } from "../screens/Mock";
import { fail, stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import { answers, mockScores, questions } from "./fixtures";

describe("ranges (where each score's quote sits in an answer)", () => {
  const text = "I showed him the usage data and the cost of two engineers, then asked which deals it would unblock.";
  it("finds quotes, numbered by score, in reading order", () => {
    const r = ranges(text, ["which deals it would unblock", "the usage data"]);
    expect(r.map((x) => [x.n, text.slice(x.start, x.end)])).toEqual([[2, "the usage data"], [1, "which deals it would unblock"]]);
  });
  it("ignores case, missing quotes and empty quotes", () => {
    expect(ranges(text, ["THE USAGE DATA"]).map((x) => x.n)).toEqual([1]);
    expect(ranges(text, ["words that are not there", "  "])).toEqual([]);
  });
  it("drops a quote that overlaps one already marked", () => {
    expect(ranges(text, ["the usage data and the cost", "data and the cost of two"]).map((x) => x.n)).toEqual([1]);
  });
});

describe("Marked", () => {
  it("wraps each quoted phrase in a numbered mark and keeps the rest as text", () => {
    const { container } = render(<Marked text="One. Two three. Four." quotes={["Two three"]} />);
    const marks = container.querySelectorAll("mark");
    expect(marks).toHaveLength(1);
    expect(marks[0].textContent).toBe("Two three1");
    expect(container.textContent).toBe("One. Two three1. Four.");
  });
});

describe("MockFeedback", () => {
  const result = { kind: "behavioral" as const, feedback: "Clear decision. Add the result.", transcript: [{ q: questions[0], a: answers[0] }, { q: questions[1], a: answers[1] }], scores: mockScores };
  it("shows every score with its quote, the marked answers and the weakest skill", () => {
    setScreen("desktop"); // a card per score
    const onDone = vi.fn();
    const { container } = render(<MockFeedback r={result} onDone={onDone} />);
    expect(screen.getByText("Clear decision. Add the result.")).toBeTruthy();
    expect(screen.getByLabelText("Answer structure").textContent).toContain("4 of 5");
    expect(screen.getByLabelText("Concrete specifics").textContent).toContain("Mastery 30%");
    expect(container.querySelectorAll("mark")).toHaveLength(2); // one quote sits in each answer
    expect(screen.getByLabelText("Next step").textContent).toContain("Concrete specifics is your weakest skill");
    expect(screen.getByText("Behavioral · 2 answers")).toBeTruthy();
  });
});

describe("MockFeedback layout", () => {
  it("shows the scores overview, folds the answers, and offers Ask the coach and Another mock", async () => {
    const calls: string[] = [];
    const r = { kind: "behavioral" as const, feedback: "ok", transcript: [{ q: "q1", a: "first answer" }, { q: "q2", a: "second answer" }], scores: mockScores };
    render(<MockFeedback r={r} onDone={() => calls.push("done")} onAgain={() => calls.push("again")} />);
    expect(screen.getByRole("region", { name: "Your scores" })).toBeTruthy();
    expect(document.querySelectorAll(".answerfold details").length).toBe(2);
    await userEvent.click(screen.getByRole("button", { name: "Back to interview" }));
    expect(calls).toContain("done");
    await userEvent.click(screen.getByRole("button", { name: "Another mock" }));
    await userEvent.click(screen.getByRole("button", { name: "← Interview prep" }));
    expect(calls).toEqual(["done", "again", "done"]);
    expect(screen.getByRole("button", { name: "Ask the coach" })).toBeTruthy();
  });
});

describe("MockFeedback first answers", () => {
  it("says First graded answer instead of quoting the 30% starting guess", () => {
    setScreen("desktop");
    const r = { kind: "behavioral" as const, feedback: "ok", transcript: [{ q: "q", a: "a" }], scores: [{ ...mockScores[0], first: true }, mockScores[1]] };
    render(<MockFeedback r={r} onDone={() => {}} />);
    expect(screen.getByLabelText("Answer structure").textContent).toContain("First graded answer");
    expect(screen.getByLabelText("Answer structure").textContent).not.toContain("Mastery 30%");
    expect(screen.getByLabelText("Concrete specifics").textContent).toContain("Mastery 30%");
  });
});

describe("Mock interview flow", () => {
  beforeEach(() => localStorage.clear());
  const start = { scenario_id: "m1", answers_left: 5, public: { kind: "behavioral", role: "Senior PM", level: "Senior", setting: "A 50-person SaaS company.", opening_question: questions[0] } };
  const routes = () => {
    let n = 0;
    return {
      "POST /mock\\?kind=behavioral": start,
      "POST /mock/m1/answer": () => { n++; return { done: n >= 5, interviewer: questions[n] ?? "", answers_left: 5 - n }; },
      "POST /mock/m1/finish": { kind: "behavioral", feedback: "Good.", transcript: answers.map((a, i) => ({ q: questions[i], a })), scores: mockScores },
    };
  };

  it("asks five questions, then grades and shows the feedback", async () => {
    const calls = stubApi(routes());
    const onExit = vi.fn();
    render(<Mock kind="behavioral" onExit={onExit} />);
    expect(await screen.findByText(questions[0])).toBeTruthy();
    expect(screen.getByText("Question 1 of 5")).toBeTruthy();
    for (let i = 0; i < 5; i++) {
      await userEvent.type(screen.getByRole("textbox"), answers[i]);
      await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
      if (i < 4) await screen.findByText(`Question ${i + 2} of 5`); else await screen.findByRole("button", { name: "Get my feedback" });
    }
    expect(screen.getByText("All 5 answered")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    const sent = calls.filter((c) => c.path.endsWith("/answer")).map((c) => (c.body as { answer: string }).answer);
    expect(sent).toEqual(answers);
    await userEvent.click(screen.getByRole("button", { name: "Get my feedback" }));
    expect(await screen.findByRole("heading", { level: 1, name: /^(Strongest: .+\. Work on: .+\.|Even across all \d+ skills\.)$/ })).toBeTruthy();
    expect(localStorage.getItem("pm-tutor.mock.me")).toBeNull(); // graded, so nothing left to resume
    await userEvent.click(screen.getByRole("button", { name: "← Interview prep" }));
    expect(onExit).toHaveBeenCalled();
  });

  it("keeps the interview after a reload and carries on without writing a new one", async () => {
    const calls = stubApi(routes());
    localStorage.setItem("pm-tutor.mock.me", JSON.stringify({ sid: "m1", kind: "behavioral", role: "Senior PM", setting: "S.", turns: [{ q: questions[0], a: answers[0] }], pending: questions[1], done: false }));
    render(<Mock kind="behavioral" onExit={() => {}} />);
    expect(await screen.findByText("Question 2 of 5")).toBeTruthy();
    expect(screen.getByText(answers[0])).toBeTruthy();
    expect(calls.filter((c) => c.path.includes("/mock?"))).toHaveLength(0);
  });

  it("will not send an empty answer", async () => {
    stubApi(routes());
    render(<Mock kind="behavioral" onExit={() => {}} />);
    await screen.findByText(questions[0]);
    expect((screen.getByRole("button", { name: "Send answer" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows why the interview could not start, and lets you leave", async () => {
    stubApi({ "POST /mock\\?kind=behavioral": fail(502, "Could not write a sound interview just now. Try again in a moment.") });
    const onExit = vi.fn();
    render(<Mock kind="behavioral" onExit={onExit} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not write a sound interview");
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onExit).toHaveBeenCalled();
  });

  it("keeps the learner's answer when the interviewer fails to reply", async () => {
    stubApi({ ...routes(), "POST /mock/m1/answer": fail(502, "The interviewer did not reply") });
    render(<Mock kind="behavioral" onExit={() => {}} />);
    await screen.findByText(questions[0]);
    await userEvent.type(screen.getByRole("textbox"), "My answer");
    await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
    expect((await screen.findByRole("alert")).textContent).toBe("The interviewer did not reply");
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe("My answer");
    await waitFor(() => expect(screen.getByText("Question 1 of 5")).toBeTruthy());
  });
});
