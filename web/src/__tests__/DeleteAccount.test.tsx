import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: null as null | { uid: string; name: string },
  confirm: vi.fn(() => Promise.resolve()), signOut: vi.fn(() => Promise.resolve()) }));
vi.mock("../auth", () => ({
  authEnabled: true,
  watchSession: (cb: (s: unknown) => void) => { cb(auth.session); return () => {}; },
  signInWithGoogle: () => Promise.resolve(),
  signOutNow: auth.signOut,
  confirmIdentity: auth.confirm,
  idToken: () => Promise.resolve("t"),
}));

import App from "../App";
import { forgetLearner, GONE_HEADER } from "../account";
import { stubApi } from "../test-utils";
import { setScreen } from "../test-screen";
import { progress } from "./fixtures";

const gone = (status: number, state: string) => new Response(JSON.stringify({ detail: "This account was deleted." }), { status, headers: { [GONE_HEADER]: state } });
const home = {
  "GET /today$": { pick: progress.skills[0], due: [], has_goal: false },
  "GET /skills$": { skills: progress.skills },
  "GET /progress$": progress,
  "GET /goal$": { goal: null, days_left: null, crunch_days: 7 },
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("pm-tutor.goalskip.u1", "1");
  auth.session = { uid: "u1", name: "Alex" };
  auth.confirm.mockClear(); auth.signOut.mockClear();
});

async function open() {
  await userEvent.click(await screen.findByRole("button", { name: "Account menu" }));
  await userEvent.click(screen.getByRole("menuitem", { name: "Delete account and data" }));
}
const confirmButton = () => screen.getByRole("button", { name: "Confirm with Google and delete" }) as HTMLButtonElement;
async function confirm() {
  await userEvent.type(screen.getByRole("textbox"), "delete");
  await userEvent.click(confirmButton());
}

describe.each(["phone", "desktop"] as const)("deleting the account on a %s", (size) => {
  beforeEach(() => setScreen(size));

  it("needs the word typed, then Google, then deletes, clears this browser and signs out", async () => {
    localStorage.setItem("pm-tutor.practice.u1.strategy", "{}");
    localStorage.setItem("pm-tutor.practice.u2", "{}");
    const calls = stubApi({ ...home, "POST /delete-account$": { deleted: true } });
    render(<App />);
    await open();
    expect(confirmButton().disabled).toBe(true);
    await confirm();
    expect(await screen.findByText("Your account is deleted")).toBeTruthy();
    expect(auth.confirm).toHaveBeenCalledTimes(1);
    expect(calls.find((c) => c.path.endsWith("/delete-account"))?.body).toEqual({ confirm: "delete" });
    expect(auth.signOut).toHaveBeenCalled();
    expect(Object.keys(localStorage)).toEqual(["pm-tutor.practice.u2"]);
  });
});

describe("delete account", () => {
  it("Keep my account goes back and sends nothing", async () => {
    const calls = stubApi(home);
    render(<App />);
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Keep my account" }));
    expect(screen.queryByText("Delete your account")).toBeNull();
    expect(calls.some((c) => c.path.endsWith("/delete-account"))).toBe(false);
  });

  it("deletes nothing when the Google window is closed", async () => {
    auth.confirm.mockRejectedValueOnce({ code: "auth/popup-closed-by-user" });
    const calls = stubApi(home);
    render(<App />);
    await open();
    await confirm();
    expect((await screen.findByRole("alert")).textContent).toContain("nothing was deleted");
    expect(calls.some((c) => c.path.endsWith("/delete-account"))).toBe(false);
  });

  it("shows Not finished when a step failed, and can finish", async () => {
    let tries = 0;
    stubApi({ ...home, "POST /delete-account$": () => (tries++ === 0 ? gone(500, "deleting") : { deleted: true }) });
    render(<App />);
    await open();
    await confirm();
    await userEvent.click(await screen.findByRole("button", { name: "Finish deleting" }));
    expect(await screen.findByText("Your account is deleted")).toBeTruthy();
  });

  it("opens on Not finished when an earlier deletion stopped part-way, with this browser's drafts cleared", async () => {
    localStorage.setItem("pm-tutor.practice.u1", JSON.stringify({ why: "private words" }));
    stubApi({ "GET /(today|skills|progress|goal)$": () => gone(410, "deleting") });
    render(<App />);
    expect(await screen.findByText("Not finished yet")).toBeTruthy();
    await act(async () => {});
    expect(Object.keys(localStorage)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("says so on another device, and clears its drafts", async () => {
    localStorage.setItem("pm-tutor.mock.u1", JSON.stringify({ sid: "s1", reply: "half typed", turns: [] }));
    stubApi({ "GET /(today|skills|progress|goal)$": () => gone(410, "deleted") });
    render(<App />);
    expect(await screen.findByText("This account was deleted")).toBeTruthy();
    await act(async () => {});
    expect(Object.keys(localStorage)).toEqual([]);
    await userEvent.click(screen.getByRole("button", { name: "Go to the start page" }));
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("forgets only this learner's keys", () => {
    ["pm-tutor.seen.u1.prd", "pm-tutor.device", "pm-tutor.sample", "pm-tutor.readaloud.u10", "other.u1"].forEach((k) => localStorage.setItem(k, "1"));
    localStorage.removeItem("pm-tutor.goalskip.u1");
    forgetLearner("u1");
    expect(Object.keys(localStorage).sort()).toEqual(["other.u1", "pm-tutor.readaloud.u10"]);
  });
});
