import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: null as null | { uid: string; name: string }, signIn: vi.fn(() => Promise.resolve()) }));
vi.mock("../auth", () => ({
  authEnabled: true,
  watchSession: (cb: (s: unknown) => void) => { cb(auth.session); return () => {}; },
  signInWithGoogle: auth.signIn,
  signOutNow: () => Promise.resolve(),
  idToken: () => Promise.resolve("t"),
}));

import App from "../App";
import { stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import { progress } from "./fixtures";

const long = "I would do CSV export first because it is one week, then single sign-on for the two deals.";

describe("sign-in page", () => {
  beforeEach(() => { localStorage.clear(); auth.session = null; auth.signIn.mockClear(); });

  it("opens the sample case and only enables Get feedback once the answer has some substance", async () => {
    render(<App />);
    expect(screen.queryByRole("textbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Try a sample case/ }));
    const feedback = screen.getByRole("button", { name: "Get feedback" }) as HTMLButtonElement;
    expect(feedback.disabled).toBe(true);
    await userEvent.type(screen.getByRole("textbox"), "too short");
    expect(feedback.disabled).toBe(true);
    await userEvent.type(screen.getByRole("textbox"), " now it is long enough to count");
    expect(feedback.disabled).toBe(false);
  });

  it("keeps the answer and asks for Google sign-in", async () => {
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: /Try a sample case/ }));
    await userEvent.type(screen.getByRole("textbox"), long);
    await userEvent.click(screen.getByRole("button", { name: "Get feedback" }));
    expect(auth.signIn).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("pm-tutor.sample")).toBe(long);
  });

  it("brings back a kept answer, with the sample already open", () => {
    localStorage.setItem("pm-tutor.sample", long);
    render(<App />);
    expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toBe(long);
  });

  it("shows why sign-in failed", async () => {
    auth.signIn.mockRejectedValueOnce(new Error("Popup closed"));
    render(<App />);
    await userEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Popup closed");
  });
});

describe("signed in", () => {
  beforeEach(() => { localStorage.clear(); auth.session = { uid: "u1", name: "Quynh" }; });
  const base = () => ({
    "GET /progress": progress,
    "GET /goal": { goal: { role: "PM", level: "Senior", company_style: "", interview_date: "" }, days_left: null, crunch_days: 14 },
  });

  it("grades a sample answer written before sign-in, shows the feedback and clears it", async () => {
    localStorage.setItem("pm-tutor.sample", long);
    const calls = stubApi({
      ...base(),
      "POST /practice/sample": { type: "prioritization", feedback: "A clear first move.", scores: [{ skill: "prio.tradeoffs", name: "Trade-offs", score: 4, quote: "CSV export first", reason: "Named.", before: 30, after: 45, next_review_in_days: 6 }], answer_key: { top3: ["c", "a", "b"], rationale: "CSV is cheapest." } },
    });
    render(<App />);
    expect(await screen.findByText("A clear first move.")).toBeTruthy();
    const post = calls.find((c) => c.path.endsWith("/practice/sample"))!;
    expect(post.path).toContain("/learners/u1/");
    expect(JSON.stringify(post.body)).toContain(long);
    expect(localStorage.getItem("pm-tutor.sample")).toBeNull();
  });

  it("lets the learner retry or skip when grading fails", async () => {
    localStorage.setItem("pm-tutor.sample", long);
    stubApi({ ...base(), "POST /practice/sample": new Response(JSON.stringify({ detail: "The tutor is busy" }), { status: 503 }) });
    render(<App />);
    expect((await screen.findByRole("alert")).textContent).toContain("The tutor is busy");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Skip to practice" })).toBeTruthy();
    expect(localStorage.getItem("pm-tutor.sample")).toBe(long); // not lost
  });

  it("drops the kept sample answer when the one graded sample was already had", async () => {
    localStorage.setItem("pm-tutor.sample", long);
    stubApi({ ...base(), "POST /practice/sample": new Response(JSON.stringify({ detail: "You already had feedback on the sample case." }), { status: 410 }) });
    render(<App />);
    expect((await screen.findByRole("alert")).textContent).toContain("already had feedback");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    expect(screen.getByRole("button", { name: "Go to practice" })).toBeTruthy();
    expect(localStorage.getItem("pm-tutor.sample")).toBeNull();
  });

  it("shows the five tabs, Today first, and no Skills tab", async () => {
    stubApi({ ...base(), "GET /today": { pick: progress.skills[2], due: [], has_goal: true } });
    render(<App />);
    const names = (await screen.findAllByRole("button")).map((b) => b.textContent);
    for (const t of ["Today", "Practice", "Interview", "Progress", "History"]) expect(names).toContain(t); // the tab bar shortens "Interview prep"
    expect(names).not.toContain("Skills");
    act(() => setScreen("desktop"));
    const side = screen.getAllByRole("button").map((b) => b.textContent);
    for (const t of ["Today", "Practice", "Interview prep", "Progress", "History"]) expect(side).toContain(t);
    expect(side).not.toContain("Skills");
  });

  it("asks for a goal once, and not again after it is skipped", async () => {
    stubApi({ ...base(), "GET /goal": { goal: null, days_left: null, crunch_days: 14 } });
    const { unmount } = render(<App />);
    const skip = await screen.findByRole("button", { name: /skip/i });
    await userEvent.click(skip);
    expect(localStorage.getItem("pm-tutor.goalskip.u1")).not.toBeNull();
    unmount();
    stubApi({ ...base(), "GET /goal": { goal: null, days_left: null, crunch_days: 14 } });
    render(<App />);
    await screen.findAllByRole("button", { name: "Account menu" });
    expect(screen.queryByRole("button", { name: /skip/i })).toBeNull();
  });

  it("puts the sessions this week and Sign out behind the account icon", async () => {
    stubApi(base());
    render(<App />);
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).toBeNull();
    await userEvent.click((await screen.findAllByRole("button", { name: "Account menu" }))[0]);
    expect(await screen.findByText("4 sessions this week")).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeTruthy();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: "Sign out" })).toBeNull();
  });
});

describe("case types and layouts", () => {
  beforeEach(() => { localStorage.clear(); auth.session = { uid: "u1", name: "Quynh" }; });
  const routes = () => ({
    "GET /progress": progress, "GET /today": { pick: progress.skills[3], due: [], has_goal: true },
    "GET /goal": { goal: { role: "PM", level: "Senior", company_style: "", interview_date: "" }, days_left: null, crunch_days: 14 },
  });

  const openKind = async (label: string) => {
    await userEvent.click((await screen.findAllByRole("button", { name: "Practice" }))[0]);
    const list = await screen.findByRole("list", { name: "Case types" });
    await userEvent.click(within(list).getByRole("button", { name: new RegExp(`^${label}`) }));
  };

  it("lists the seven case types on the Practice tab before opening one", async () => {
    stubApi(routes());
    render(<App />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Practice" }))[0]);
    const list = await screen.findByRole("list", { name: "Case types" });
    expect(list.querySelectorAll("button").length).toBe(8);
  });

  it("opens on Today with the pick and a Review button for each due skill", async () => {
    const [a, b, c] = progress.skills;
    stubApi({ ...routes(), "GET /today": { pick: c, due: [a, b], has_goal: true } });
    render(<App />);
    expect(await screen.findByRole("heading", { name: c.name })).toBeTruthy();
    expect(screen.getByRole("button", { name: `Review ${a.name}` })).toBeTruthy();
    expect(screen.getByRole("button", { name: `Review ${b.name}` })).toBeTruthy();
  });

  it("lists the case types under Practice in the desktop sidebar, and Practice goes back to the list", async () => {
    setScreen("desktop");
    stubApi({ ...routes(), "POST /practice/case": new Response("{}", { status: 502 }) });
    render(<App />);
    const side = await screen.findByRole("group", { name: "Practice case types" });
    const names = Array.from(side.querySelectorAll("button")).map((x) => x.textContent);
    expect(names).toEqual(["Prioritization", "Customer interview", "Strategy", "Write a PRD", "Spot the flaw", "Metrics and success", "Read an experiment", "Stakeholder pushback"]);
    await userEvent.click(within(side).getByRole("button", { name: "Strategy" }));
    expect(within(side).getByRole("button", { name: "Strategy" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("button", { name: "← Practice" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Practice" }));
    expect(await screen.findByRole("list", { name: "Case types" })).toBeTruthy();
  });

  it("has a tab bar and a back link on a phone, and no sidebar", async () => {
    stubApi({ ...routes(), "POST /practice/case": new Response("{}", { status: 502 }) });
    render(<App />);
    await openKind("Prioritization");
    expect(screen.queryByRole("group", { name: "Practice case types" })).toBeNull();
    expect(document.querySelector(".tabbar")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "← Practice" }));
    expect(await screen.findByRole("list", { name: "Case types" })).toBeTruthy();
  });

  it("keeps what is on screen when the window crosses 900px", async () => {
    stubApi(routes());
    render(<App />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Practice" }))[0]);
    const list = await screen.findByRole("list", { name: "Case types" });
    act(() => setScreen("desktop"));
    expect(screen.getByRole("group", { name: "Practice case types" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "Case types" })).toBe(list);
  });

  it("asks for the chosen type, and the pushback option opens the conversation", async () => {
    const calls = stubApi({
      ...routes(),
      "POST /practice/case": { scenario_id: "c1", type: "strategy", focus_skill: "x", difficulty: "easy", public: { title: "A free tier from a rival", context: "c", question: "q?" } },
      "POST /pushback": { scenario_id: "p1", answers_left: 4, public: { title: "You cut bulk import", stakeholder_name: "Priya", stakeholder_role: "Head of Sales", situation: "s", opening_message: "Why was I not asked?" } },
    });
    render(<App />);
    await openKind("Strategy");
    expect(await screen.findByRole("heading", { name: "A free tier from a rival" })).toBeTruthy();
    expect(calls.some((c) => c.path.includes("kind=strategy"))).toBe(true);
    act(() => setScreen("desktop"));
    await userEvent.click(within(screen.getByRole("group", { name: "Practice case types" })).getByRole("button", { name: "Stakeholder pushback" }));
    expect(await screen.findByText("Why was I not asked?")).toBeTruthy();
    expect(calls.some((c) => c.path.endsWith("/pushback"))).toBe(true);
  });
});
