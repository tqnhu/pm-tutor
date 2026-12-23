import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { summarise } from "../components/SkillSummary";
import Practice from "../screens/Practice";
import { stubApi } from "../test-utils";

const pub = { title: "A rival goes free", context: "c", question: "q" };
const first = { scenario_id: "s1", type: "strategy", focus_skill: "str.recommendation", difficulty: "easy", public: pub };
const tips = [{ skill: "str.recommendation", name: "Recommendation", score: 2, reason: "Say what you leave out." }];
const result = (score: number, extra = {}) => ({ type: "strategy", feedback: "Clear.", answer_key: {},
  scores: [{ ...tips[0], score, quote: "not go free", before: 30, after: 40, next_review_in_days: 2 }], ...extra });
const ANSWER = "I would not go free and would make the reminders stronger this quarter.";

beforeEach(() => localStorage.clear());

describe("Revise this answer", () => {
  it("reopens the answer from a pencil on the feedback and shows the change", async () => {
    const calls = stubApi({ "GET /work": { items: [] }, "POST /practice/case": first, "POST /practice/s1/submit": result(2),
      "POST /practice/s1/revise": { ...first, scenario_id: "s2", difficulty: "revision", revision: { tips }, version: 2 },
      "PUT /work/strategy": { version: 3 }, "POST /practice/s2/submit": result(4, { revision: { before: { "str.recommendation": 2 } } }) });
    render(<Practice kind="strategy" goList={() => {}} />);
    await userEvent.type(await screen.findByRole("textbox"), ANSWER);
    await userEvent.click(screen.getByRole("button", { name: "Submit answer" }));
    await userEvent.click(await screen.findByRole("button", { name: "Revise this answer" }));
    const box = await screen.findByRole("textbox") as HTMLTextAreaElement;
    expect(box.value).toBe(ANSWER);
    expect(screen.getByText("Say what you leave out.")).toBeTruthy();

    await userEvent.type(box, " No free tier.");
    await userEvent.click(screen.getByRole("button", { name: /Back to feedback/ }));
    await userEvent.click(screen.getByRole("button", { name: "Revise this answer" }));
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(`${ANSWER} No free tier.`);

    await userEvent.click(screen.getByRole("button", { name: "Submit revision" }));
    await waitFor(() => expect(screen.getByText("+2")).toBeTruthy());
    expect(screen.queryByText(/mastery|Before|of 5 now/i)).toBeNull();
    expect(calls.filter((c) => c.path.endsWith("/revise"))).toHaveLength(1);
  });

  it("leaves revised answers out of the skill summary", () => {
    const now = Date.parse("2026-12-23T12:00:00Z"), at = "2026-12-23T10:00:00Z";
    const item = { id: "g2", at, type: "strategy", title: "t", feedback: "f", scores: [{ skill: "a", name: "A", score: 5, quote: "", reason: "" }],
      attempts: [{ no: 1, id: "g1", at: "2026-12-23T09:00:00Z", avg: 2, scores: { a: 2 }, detail: true },
        { no: 2, id: "g2", at, avg: 5, scores: { a: 5 }, detail: true, revision: true }] };
    expect(summarise([item], now)[0].today).toBe(2);
  });
});
