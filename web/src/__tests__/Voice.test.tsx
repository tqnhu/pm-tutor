import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Mock from "../screens/Mock";
import { join } from "../voice";
import { stubApi } from "../test-utils";
import { mockScores, questions } from "./fixtures";

/** A stand-in for the browser's SpeechRecognition that the test can speak into. */
class FakeRec {
  static last: FakeRec | null = null;
  lang = ""; continuous = false; interimResults = false;
  onresult: ((e: unknown) => void) | null = null; onerror: ((e: { error: string }) => void) | null = null; onend: (() => void) | null = null;
  started = false; stopped = false;
  constructor() { FakeRec.last = this; }
  start() { this.started = true; }
  stop() { this.stopped = true; this.onend?.(); }
  abort() { this.onend?.(); }
  say(parts: { t: string; final: boolean }[]) {
    this.onresult?.({ resultIndex: 0, results: parts.map((p) => Object.assign([{ transcript: p.t }], { isFinal: p.final })) });
  }
}
const spoken: string[] = [];
class FakeUtter { text: string; lang = ""; onstart: (() => void) | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } }
const synth = { speak: vi.fn((u: FakeUtter) => { spoken.push(u.text); u.onstart?.(); }), cancel: vi.fn() };

const start = { scenario_id: "m1", answers_left: 5, public: { kind: "behavioral", role: "Senior PM", level: "Senior", setting: "A 50-person SaaS company.", opening_question: questions[0] } };
const routes = () => ({
  "POST /mock\\?kind=behavioral": start,
  "POST /mock/m1/answer": { done: false, interviewer: questions[1], answers_left: 4 },
  "POST /mock/m1/finish": { kind: "behavioral", feedback: "Good.", transcript: [], scores: mockScores },
});

describe("join", () => {
  it("adds a spoken chunk with one space and ignores empty ones", () => {
    expect(join("", " hello ")).toBe("hello");
    expect(join("I said no.", "Then I explained.")).toBe("I said no. Then I explained.");
    expect(join("keep this ", "  ")).toBe("keep this ");
  });
});

describe("voice in the mock interview", () => {
  beforeEach(() => { localStorage.clear(); spoken.length = 0; FakeRec.last = null; synth.speak.mockClear(); synth.cancel.mockClear(); });
  afterEach(() => { vi.unstubAllGlobals(); delete (window as unknown as Record<string, unknown>).webkitSpeechRecognition; delete (window as unknown as Record<string, unknown>).speechSynthesis; });
  const withSpeech = () => {
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition = FakeRec;
    (window as unknown as Record<string, unknown>).speechSynthesis = synth;
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtter);
  };

  it("shows no mic and says so when the browser cannot recognise speech", async () => {
    stubApi(routes());
    render(<Mock kind="behavioral" onExit={() => {}} />);
    await screen.findByText(questions[0]);
    expect(screen.queryByRole("button", { name: /answer by voice/i })).toBeNull();
    expect(screen.getByText(/Voice answers need Chrome, Edge or Safari/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /read questions aloud/i })).toBeNull();
  });

  it("types what you say into the answer, shows the unfinished part, and lets you edit before sending", async () => {
    withSpeech();
    const calls = stubApi(routes());
    render(<Mock kind="behavioral" onExit={() => {}} />);
    await screen.findByText(questions[0]);
    await userEvent.click(screen.getByRole("button", { name: "Answer by voice" }));
    expect(FakeRec.last?.started).toBe(true);
    expect(screen.getByText("Listening…")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send answer" }) as HTMLButtonElement).disabled).toBe(true);
    act(() => FakeRec.last!.say([{ t: "I said no to the bulk import", final: true }, { t: " because of the data", final: false }]));
    expect(screen.getByLabelText("What you are saying").textContent).toBe("I said no to the bulk import because of the data");
    await userEvent.click(screen.getByRole("button", { name: "Stop recording" }));
    const box = (await screen.findByRole("textbox")) as HTMLTextAreaElement;
    expect(box.value).toBe("I said no to the bulk import"); // the unfinished part is not kept
    await userEvent.type(box, " and I showed the numbers.");
    expect(screen.getByRole("button", { name: "Add to your answer by voice" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
    await screen.findByText("Answer 2 of 5");
    expect((calls.find((c) => c.path.endsWith("/answer"))!.body as { answer: string }).answer).toBe("I said no to the bulk import and I showed the numbers.");
  });

  it("explains a blocked microphone", async () => {
    withSpeech();
    stubApi(routes());
    render(<Mock kind="behavioral" onExit={() => {}} />);
    await screen.findByText(questions[0]);
    await userEvent.click(screen.getByRole("button", { name: "Answer by voice" }));
    act(() => FakeRec.last!.onerror?.({ error: "not-allowed" }));
    expect((await screen.findByRole("alert")).textContent).toContain("microphone is blocked");
  });

  it("reads questions aloud only when switched on, remembers the choice, and can replay or stop", async () => {
    withSpeech();
    stubApi(routes());
    const { unmount } = render(<Mock kind="behavioral" onExit={() => {}} />);
    await screen.findByText(questions[0]);
    expect(spoken).toEqual([]); // off by default
    await userEvent.click(screen.getByRole("button", { name: /read questions aloud: off/i }));
    expect(spoken).toEqual([questions[0]]);
    expect(localStorage.getItem("pm-tutor.readaloud.me")).toBe("1");
    await userEvent.click(screen.getByRole("button", { name: "Stop reading" }));
    expect(synth.cancel).toHaveBeenCalled();
    await userEvent.type(screen.getByRole("textbox"), "My answer.");
    await userEvent.click(screen.getByRole("button", { name: "Send answer" }));
    await screen.findByText("Answer 2 of 5");
    await waitFor(() => expect(spoken).toEqual([questions[0], questions[1]])); // the next question is read automatically
    unmount();
    synth.cancel.mockClear();
    render(<Mock kind="behavioral" onExit={() => {}} />); // reload: the interview resumes and the toggle is still on
    await screen.findByText(questions[1]);
    expect(screen.getByRole("button", { name: /read questions aloud: on/i })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /^Stop reading$|Read this question again/ }));
  });

  it("stops the interviewer before the mic opens, so the mic does not hear it", async () => {
    withSpeech();
    stubApi(routes());
    render(<Mock kind="behavioral" onExit={() => {}} />);
    await screen.findByText(questions[0]);
    synth.cancel.mockClear();
    await userEvent.click(screen.getByRole("button", { name: "Answer by voice" }));
    expect(synth.cancel).toHaveBeenCalled();
  });
});
