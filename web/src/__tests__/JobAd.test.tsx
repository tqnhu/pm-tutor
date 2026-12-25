import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { CoachProvider } from "../coach/Coach";
import Interview from "../screens/Interview";
import { buildPlan } from "../lib";
import { fail, stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import type { Skill } from "../api";
import { progress } from "./fixtures";

vi.mock("../auth", () => ({
  authEnabled: false, watchSession: (cb: (s: unknown) => void) => { cb({ uid: "u1", name: "Q" }); return () => {}; },
  signInWithGoogle: () => Promise.resolve(), signOutNow: () => Promise.resolve(), idToken: () => Promise.resolve(null),
}));

const skill = (id: string, name: string, mastery: number, interview_only = false): Skill =>
  ({ id, name, group: "g", mastery, due: false, interview_only, kind: "metrics", evidence: 2, last_practiced: null, next_review: null });
const skills = [skill("int.specifics", "Interview: concrete specifics", 30, true), skill("met.guardrail", "Metrics: guardrail", 30), skill("stk.listens_first", "Stakeholders: listening first", 55)];
const job = { title: "Senior PM, Payments", areas: [{ id: "met", quote: "the metrics behind it" }, { id: "stk", quote: "align risk and finance" }], topics: ["checkout", "bank partners"] };
const day = new Date(); day.setDate(day.getDate() + 12);
const date = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;
const goal = { role: "Senior PM", level: "Senior", company_style: "", interview_date: date, days: [0, 1, 2, 3, 4, 5, 6], minutes: 20, focus: "interview" };
const state = (g: object | null) => ({ goal: g, days_left: g ? 12 : null, crunch_days: 14 });
const AD = "Senior Product Manager, Payments. You will own checkout conversion and the metrics behind it. ".repeat(3);
const show = () => render(<CoachProvider><Interview onChange={() => {}} onPractise={() => {}} /></CoachProvider>);

beforeEach(() => { localStorage.clear(); setScreen("phone"); });

describe("the plan with a job ad", () => {
  it("keeps the mock days and alternates the others between the ad's cases and interview skills", () => {
    const plain = buildPlan(date, skills.slice(0, 1), {}, new Date(), goal.days);
    const aimed = buildPlan(date, skills.slice(0, 1), {}, new Date(), goal.days, { all: skills, areas: ["met", "stk"] });
    expect(aimed.map((d) => d.kind === "mock")).toEqual(plain.map((d) => d.kind === "mock"));
    expect(aimed.filter((d) => d.kind === "case" || d.kind === "skill").slice(0, 4).map((d) => d.label))
      .toEqual(["Metrics case", "Interview: concrete specifics", "Stakeholder pushback", "Interview: concrete specifics"]);
    expect(aimed[0]).toMatchObject({ practice: "metrics", note: "guardrail · 30%", ad: true });
    expect(aimed.find((d) => d.kind === "mock")).toMatchObject({ mock: "metrics", ad: true });
  });
});

describe("adding a job ad", () => {
  it("reads the ad, lets an area be unticked and saves the rest on the goal", async () => {
    const calls = stubApi({
      "GET /progress": { ...progress, skills }, "GET /goal": state(goal), "GET /coach": { messages: [], asks: 0, phase: "plan" },
      "POST /goal/job-ad": { job, level: "Senior" },
      "PUT /goal": (b: unknown) => state({ ...goal, ...(b as object) }),
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Paste a job ad" }));
    const read = screen.getByRole("button", { name: "Read the ad" }) as HTMLButtonElement;
    expect(read.disabled).toBe(true);
    await userEvent.click(screen.getByLabelText("Job ad text"));
    await userEvent.paste(AD);
    await userEvent.click(read);
    await userEvent.click(await screen.findByRole("checkbox", { name: /Stakeholders/ }));
    await userEvent.click(screen.getByRole("button", { name: "Use in my plan" }));
    expect(await screen.findByText("Metrics · 30%")).toBeTruthy();
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({ job: { areas: [{ id: "met" }] }, interview_date: date });
    expect(screen.getByText(/interview skills and the job ad's skills only/)).toBeTruthy();
  });

  it("starts a goal from the ad when there is none", async () => {
    const calls = stubApi({
      "GET /progress": { ...progress, skills }, "GET /goal": state(null), "GET /coach": { messages: [], asks: 0, phase: "plan" },
      "POST /goal/job-ad": { job, level: "Senior" }, "PUT /goal": state({ ...goal, job }),
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Start from a job ad" }));
    await userEvent.click(screen.getByLabelText("Job ad text"));
    await userEvent.paste(AD);
    await userEvent.click(screen.getByRole("button", { name: "Read the ad" }));
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect((screen.getByLabelText("Role") as HTMLInputElement).value).toBe("Senior PM, Payments");
    await userEvent.click(screen.getByRole("button", { name: "Save goal" }));
    expect(calls.find((c) => c.method === "PUT")!.body).toMatchObject({ level: "Senior", job });
  });

  it("keeps the text when reading fails, and removes a saved ad", async () => {
    const calls = stubApi({
      "GET /progress": { ...progress, skills }, "GET /goal": state({ ...goal, job }), "GET /coach": { messages: [], asks: 0, phase: "plan" },
      "POST /goal/job-ad": () => fail(502, "Could not read the ad just now."), "PUT /goal": state(goal),
    });
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Replace ad" }));
    await userEvent.click(screen.getByLabelText("Job ad text"));
    await userEvent.paste(AD);
    await userEvent.click(screen.getByRole("button", { name: "Read the ad" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not read");
    expect((screen.getByLabelText("Job ad text") as HTMLTextAreaElement).value).toBe(AD);
    await userEvent.click(screen.getByRole("button", { name: /Interview prep/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Remove" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove ad" }));
    expect(await screen.findByRole("button", { name: "Paste a job ad" })).toBeTruthy();
    expect((calls.find((c) => c.method === "PUT")!.body as { job: unknown }).job).toBeNull();
  });
});

describe("a case from the plan", () => {
  const metricsCase = { scenario_id: "s1", type: "metrics", focus_skill: "met.guardrail", difficulty: "easy",
    public: { title: "Faster checkout, more fraud?", context: "A payments firm.", change: "Skip a check.", for_job: true } };
  const routes = (post: unknown) => ({
    "GET /progress": { ...progress, skills }, "GET /goal": state({ ...goal, job }), "GET /coach": { messages: [], asks: 0, phase: "plan" },
    "POST /practice/case": post,
  });
  const open = async () => {
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /^Interview/ }));
    const list = (await screen.findByText("Your plan")).closest("section")!.querySelector<HTMLElement>("[role=list]")!;
    await userEvent.click(within(within(list).getAllByRole("listitem")[0]).getByRole("button"));
  };

  it("writes one for the job and labels it", async () => {
    const calls = stubApi(routes(metricsCase));
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Write my case" }));
    expect(await screen.findByText("For your job ad")).toBeTruthy();
    expect(calls.find((c) => c.path.includes("/practice/case"))!.path).toContain("kind=metrics&personal=true");
  });

  it("offers a ready-made case when writing fails", async () => {
    let n = 0;
    const calls = stubApi(routes(() => (n++ === 0 ? fail(502, "Could not write a sound case just now.") : { ...metricsCase, public: { ...metricsCase.public, for_job: false } })));
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Write my case" }));
    await userEvent.click(await screen.findByRole("button", { name: "Use a ready-made case" }));
    expect(await screen.findByText("Faster checkout, more fraud?")).toBeTruthy();
    expect(screen.queryByText("For your job ad")).toBeNull();
    expect(calls.filter((c) => c.path.includes("/practice/case"))[1].path).toContain("ready=true");
  });

  it("asks before replacing a case that is in progress", async () => {
    localStorage.setItem("pm-tutor.practice.u1.metrics", JSON.stringify({ case: metricsCase, picks: [], why: "", parts: ["my draft"], startedAt: Date.now(), chat: [], left: 10, summarising: false }));
    const calls = stubApi(routes(metricsCase));
    await open();
    expect(screen.getByText(/unfinished metrics case/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Continue it" }));
    expect(await screen.findByDisplayValue("my draft")).toBeTruthy();
    expect(calls.some((c) => c.path.includes("/practice/case"))).toBe(false);
  });
});
