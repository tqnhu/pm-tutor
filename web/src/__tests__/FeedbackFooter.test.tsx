import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import Feedback from "../screens/Feedback";
import { MockFeedback } from "../screens/Mock";
import { mockScores } from "./fixtures";
import { setScreen } from "../test-screen";

const names = () => screen.getAllByRole("button").map((b) => b.textContent);
const caseResult = { type: "strategy" as const, feedback: "ok", answer_key: { strong_points: ["x"] }, scores: mockScores };

describe("feedback screens end the same way", () => {
  it("a practice case and stakeholder pushback offer the same actions", () => {
    const { unmount } = render(<Feedback result={caseResult} items={[]} onNext={() => {}} onDone={() => {}} />);
    const forCase = names().filter((n) => /coach|another|back to/i.test(n ?? ""));
    unmount();
    render(<MockFeedback r={{ kind: "pushback", feedback: "ok", transcript: [{ q: "q", a: "a" }], scores: mockScores }} onDone={() => {}} />);
    const forPush = names().filter((n) => /coach|another|back to/i.test(n ?? ""));
    expect(forPush).toEqual(forCase);
    expect(forCase).toEqual(["Back to practice", "Ask the coach", "Another case"]);
  });
  it("the mock interview says Another mock and Back to interview", () => {
    render(<MockFeedback r={{ kind: "behavioral", feedback: "ok", transcript: [{ q: "q", a: "a" }], scores: mockScores }} onDone={() => {}} />);
    expect(screen.getByRole("button", { name: "Another mock" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back to interview" })).toBeTruthy();
  });
  it("desktop mock feedback has one way back, the link at the top", () => {
    setScreen("desktop");
    render(<MockFeedback r={{ kind: "behavioral", feedback: "ok", transcript: [{ q: "q", a: "a" }], scores: mockScores }} onDone={() => {}} />);
    expect(names().filter((n) => /back to|interview prep/i.test(n ?? ""))).toEqual(["\u2190 Interview prep"]);
  });
});
