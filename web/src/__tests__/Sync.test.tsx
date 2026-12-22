import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import type { Work } from "../api";
import Mock from "../screens/Mock";
import Practice from "../screens/Practice";
import { discard, merge, pull, push, readLocal, writeLocal, deviceId } from "../sync";
import { fail, stubApi } from "../test-utils";

const pub = { title: "A free tier from a rival", context: "Churn is 2.1% a month.", question: "Do you respond?" };
const work = (o: Partial<Work> = {}): Work => ({ slot: "strategy", sid: "c1", type: "strategy", version: 2, writer: "other", difficulty: "medium",
  public: pub, turns: [], draft: { why: "Typed on my phone, about holding the price.", elapsed: 125, paused: true }, ...o });
const local = (o: object = {}) => ({ case: { scenario_id: "c1", type: "strategy", focus_skill: "x", difficulty: "medium", public: pub },
  picks: [], why: "Older text on the laptop.", startedAt: Date.now(), chat: [], left: 10, summarising: false, rev: 1, ...o });
const open = () => render(<Practice kind="strategy" goProgress={() => {}} />);
const box = () => screen.getByRole("textbox") as HTMLTextAreaElement;
const back = () => window.dispatchEvent(new Event("focus"));

beforeEach(() => localStorage.clear());

describe("picking up work from another device", () => {
  it("opens the case and draft the server holds instead of writing a new one", async () => {
    const calls = stubApi({ "GET /work$": { items: [work()] } });
    open();
    expect(await screen.findByRole("heading", { name: pub.title })).toBeTruthy();
    expect(box().value).toBe("Typed on my phone, about holding the price.");
    expect(await screen.findByText("2:05")).toBeTruthy(); // the clock carries on too
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("replaces an older local draft when the app comes back into view, and says so", async () => {
    let items = [work({ version: 1, writer: "", draft: {} })];
    stubApi({ "GET /work$": () => ({ items }) });
    writeLocal("strategy", local());
    open();
    expect(box().value).toBe("Older text on the laptop.");
    items = [work()];
    back();
    await waitFor(() => expect(box().value).toBe("Typed on my phone, about holding the price."));
    expect(screen.getByRole("status").textContent).toContain("your other device");
  });

  it("says when the case was finished elsewhere, and writes a new one only when asked", async () => {
    const calls = stubApi({ "GET /work$": { items: [] }, "POST /practice/case": { scenario_id: "c2", type: "strategy", focus_skill: "x", difficulty: "medium", public: { ...pub, title: "Next case" } } });
    writeLocal("strategy", local());
    open();
    expect(await screen.findByText(/finished or closed on your other device/)).toBeTruthy();
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Write a new case" }));
    expect(await screen.findByRole("heading", { name: "Next case" })).toBeTruthy();
  });

  it("does not write a new case when it cannot check for one", async () => {
    const calls = stubApi({ "GET /work$": fail(500, "down") });
    open();
    expect((await screen.findByRole("alert")).textContent).toContain("Could not check");
    expect(calls.some((c) => c.method === "POST")).toBe(false);
  });

  it("keeps showing the local draft when offline", async () => {
    stubApi({ "GET /work$": fail(500, "down") });
    writeLocal("strategy", local());
    open();
    await new Promise((r) => setTimeout(r, 20));
    expect(box().value).toBe("Older text on the laptop.");
  });

  it("opens a mock conversation started elsewhere", async () => {
    stubApi({ "GET /work$": { items: [{ slot: "mock", sid: "m1", type: "mock_interview", version: 1, writer: "", draft: { reply: "Half an answer" },
      public: { kind: "behavioral", role: "Senior PM", setting: "A SaaS firm." }, turns: [{ q: "First question?", a: "First answer." }], pending: "Second question?", done: false }] } });
    render(<Mock kind="behavioral" onExit={() => {}} />);
    expect(await screen.findByText("Second question?")).toBeTruthy();
    expect(screen.getByText("Question 2 of 5")).toBeTruthy();
    expect(box().value).toBe("Half an answer");
  });
});

describe("saving drafts", () => {
  it("sends what was typed, on top of the version it saw", async () => {
    const calls = stubApi({ "GET /work$": { items: [work({ version: 4, draft: { why: "Start." } })] }, "PUT /work/strategy": { version: 5 } });
    open();
    await userEvent.type(await screen.findByRole("textbox"), " More.");
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")).toBeTruthy(), { timeout: 3000 });
    const body = calls.find((c) => c.method === "PUT")!.body as { base: number; sid: string; draft: { why: string } };
    expect([body.sid, body.base, body.draft.why]).toEqual(["c1", 4, "Start. More."]);
    await waitFor(() => expect(readLocal<{ rev: number; dirty: boolean }>("strategy")).toMatchObject({ rev: 5, dirty: false }));
  });

  it("takes the newer copy when the save is refused", async () => {
    stubApi({ "PUT /work/strategy": fail(409, "moved on"), "GET /work$": { items: [work({ version: 7 })] } });
    writeLocal("strategy", local({ dirty: true }));
    expect(await push("strategy")).toBe("conflict");
    expect(await pull("strategy")).toBe("updated");
    expect(readLocal<{ why: string; rev: number }>("strategy")).toMatchObject({ why: "Typed on my phone, about holding the price.", rev: 7 });
  });

  it("stays dirty while offline", async () => {
    stubApi({ "PUT /work/strategy": fail(500, "down") });
    writeLocal("strategy", local({ dirty: true }));
    expect(await push("strategy")).toBe("offline");
    expect(readLocal<{ dirty: boolean }>("strategy")!.dirty).toBe(true);
  });

  it("removes a discarded exercise from the server too", async () => {
    const calls = stubApi({ "DELETE /work/pushback": { ok: true } });
    writeLocal("pushback", { sid: "p1" });
    discard("pushback");
    await waitFor(() => expect(calls.map((c) => c.path)).toEqual(["/api/learners/me/work/pushback?sid=p1"]));
    expect(readLocal("pushback")).toBeNull();
  });
});

describe("merge", () => {
  const codec = { key: "k", sid: (s: { sid: string }) => s.sid, stamp: () => "", draft: () => ({}), meta: () => undefined,
    text: (s: { why?: string }) => s.why ?? "", fromServer: (w: Work) => ({ sid: w.sid, why: w.draft.why ?? "", rev: w.version }), catchUp: (s: object) => s } as never;
  const run = (l: object | null, w?: Work) => merge(codec, l as never, w) as { next: Record<string, unknown> | null; note: string };

  it("keeps this device's newer text when the newer version is its own save", () => {
    const r = run({ sid: "c1", why: "newest", rev: 1, dirty: true }, work({ writer: deviceId() }));
    expect(r.next).toMatchObject({ why: "newest", rev: 2, dirty: true });
  });
  it("keeps unsent text when the other device changed only the clock", () => {
    const r = run({ sid: "c1", why: "newest", base: "same", rev: 1, dirty: true }, work({ version: 2, draft: { why: "same", paused: true } }));
    expect(r.next).toMatchObject({ why: "newest", rev: 2, dirty: true });
  });
  it("takes the server's text when both devices wrote", () => {
    const r = run({ sid: "c1", why: "mine", base: "same", rev: 1, dirty: true }, work({ version: 2, draft: { why: "theirs" } }));
    expect(r.next).toMatchObject({ why: "theirs", base: "theirs" });
  });
  it("uploads a draft written before syncing existed", () => {
    expect(run({ sid: "c1", why: "old" }).next).toMatchObject({ why: "old", dirty: true });
  });
  it("drops quietly a case that was submitted here", () => {
    expect(run({ sid: "c1", rev: 3, graded: true })).toEqual({ next: null, note: "" });
  });
});
