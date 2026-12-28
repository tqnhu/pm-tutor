import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { GLOSSARY, LESSONS } from "../lessons";
import { PractiseContext } from "../lessons/LessonBody";
import { MockFeedback } from "../screens/Mock";
import Lessons from "../screens/Lessons";
import { stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import { answers, mockScores, progress, questions, skills } from "./fixtures";

const result = { kind: "behavioral" as const, feedback: "Clear decision.", transcript: [{ q: questions[0], a: answers[0] }], scores: mockScores };

describe("lesson links on feedback", () => {
  it("links only the skills scoring 3 or less, and returns to the same feedback", async () => {
    setScreen("desktop");
    render(<MockFeedback r={result} onDone={() => {}} />);
    expect(within(screen.getByLabelText("Answer structure")).queryByRole("button", { name: /Lesson:/ })).toBeNull();
    const link = within(screen.getByLabelText("Concrete specifics")).getByRole("button", { name: /Lesson: STAR answers/ });
    expect(within(screen.getByLabelText("Next step")).getByRole("button", { name: /Read the lesson: STAR answers/ })).toBeTruthy();
    await userEvent.click(link);
    const dialog = screen.getByRole("dialog", { name: "Lesson: STAR answers" });
    expect(dialog.textContent).toContain("Skill: Concrete specifics");
    expect(within(dialog).queryByRole("button", { name: "Go to mock interviews" })).toBeNull(); // nowhere to go from here
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Clear decision.")).toBeTruthy();
    expect(document.activeElement).toBe(link);
  });

  it("closes the lesson before opening its exercise", async () => {
    const practise = vi.fn();
    render(<PractiseContext.Provider value={practise}><MockFeedback r={result} onDone={() => {}} /></PractiseContext.Provider>);
    await userEvent.click(screen.getByRole("button", { name: /Read the lesson/ }));
    await userEvent.click(screen.getByRole("button", { name: "Go to mock interviews" }));
    expect(practise).toHaveBeenCalledWith("mock");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the library", () => {
  beforeEach(() => { localStorage.clear(); stubApi({ "GET /skills": { skills } }); });

  it("lists every lesson, marks weak skills and opens one on a phone", async () => {
    render(<Lessons onBack={() => {}} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(LESSONS.length);
    expect((await screen.findAllByText("A weak skill of yours")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /RICE scoring/ }).textContent).toContain("A weak skill");
    expect(screen.getByRole("button", { name: /Naming the trade-off/ }).textContent).not.toContain("A weak skill");
    await userEvent.click(screen.getByRole("button", { name: /RICE scoring/ }));
    expect(screen.getByRole("heading", { name: "RICE scoring" })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Lessons/ }));
    expect(screen.getByRole("heading", { name: "Lessons" })).toBeTruthy();
  });

  it("shows the list beside the lesson on desktop", async () => {
    setScreen("desktop");
    render(<Lessons onBack={() => {}} />);
    expect(screen.getByRole("article", { name: LESSONS[0].title })).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Guardrail metrics/ }));
    expect(screen.getByRole("article", { name: "Guardrail metrics" })).toBeTruthy();
  });

  it("searches the glossary and opens a framework's lesson over it", async () => {
    render(<Lessons onBack={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Glossary A–Z" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(GLOSSARY.length);
    const find = screen.getByRole("searchbox");
    await userEvent.type(find, "kano");
    expect(screen.getByRole("listitem").textContent).toContain("Definition only");
    await userEvent.clear(find);
    await userEvent.type(find, "zzz");
    expect(screen.getByRole("status").textContent).toBe("No framework by that name.");
    await userEvent.clear(find);
    await userEvent.type(find, "rice");
    await userEvent.click(screen.getByRole("button", { name: /Lesson: RICE scoring/ }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: /Back to glossary/ }));
    expect((screen.getByRole("searchbox") as HTMLInputElement).value).toBe("rice");
  });
});

describe("where Lessons is reached from", () => {
  const api = () => stubApi({ "GET /skills": { skills }, "GET /goal": { goal: null }, "GET /progress": progress, "GET /today": { pick: skills[0], due: [], has_goal: false }, "GET /history": { sessions: [] }, "GET /activity": { items: [] } });
  beforeEach(() => { localStorage.clear(); localStorage.setItem("pm-tutor.goalskip.me", "1"); api(); });

  it("is a row at the foot of Practice on a phone, with no sixth tab", async () => {
    render(<App />);
    const tabs = screen.getByRole("navigation", { name: "Main" });
    expect(within(tabs).getAllByRole("button")).toHaveLength(5);
    await userEvent.click(within(tabs).getByRole("button", { name: "Practice" }));
    await userEvent.click(screen.getByRole("button", { name: /Lessons and glossary/ }));
    expect(screen.getByRole("heading", { name: "Lessons" })).toBeTruthy();
    expect(within(tabs).getByRole("button", { name: "Practice" }).getAttribute("aria-current")).toBe("page");
  });

  it("is in the sidebar on desktop, and Practice has no extra row", async () => {
    setScreen("desktop");
    render(<App />);
    const nav = screen.getByRole("navigation", { name: "Main" });
    await userEvent.click(within(nav).getByRole("button", { name: "Practice" }));
    expect(screen.queryByRole("button", { name: /Lessons and glossary/ })).toBeNull();
    await userEvent.click(within(nav).getByRole("button", { name: "Lessons" }));
    expect(screen.getByRole("heading", { name: "Lessons" })).toBeTruthy();
  });
});
