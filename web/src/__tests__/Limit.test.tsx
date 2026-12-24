import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import Practice from "../screens/Practice";
import Today from "../screens/Today";
import { stubApi } from "../test-utils";
import { progress, skills } from "./fixtures";

const go = { practice: () => {}, interview: () => {}, progress: () => {}, review: () => {} };
const today = (budget: string) => ({ "GET /today": { pick: skills[0], due: progress.due, has_goal: false, budget },
  "GET /goal": { goal: null, days_left: null, crunch_days: 7 }, "GET /skills": { skills: [] }, "GET /activity": { attempts: [] } });

describe("the shared daily limit", () => {
  it.each([["new_paused", "New exercises are paused until midnight UTC"], ["paused", "Grading and the tutor are paused until midnight UTC"]])(
    "says on Today what is %s", async (budget, title) => {
      stubApi(today(budget));
      render(<Today go={go} />);
      expect(await screen.findByRole("heading", { name: title })).toBeTruthy();
      expect((screen.getByRole("button", { name: "Ask the tutor" }) as HTMLButtonElement).disabled).toBe(true);
    });

  it("shows nothing when there is room", async () => {
    stubApi(today("ok"));
    render(<Today go={go} />);
    expect(((await screen.findByRole("button", { name: "Ask the tutor" })) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("offers a way out, not a retry, when a new case is refused", async () => {
    localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => init?.method === "POST"
      ? new Response(JSON.stringify({ detail: "New cases are paused until midnight UTC." }), { status: 429 })
      : new Response(JSON.stringify({ items: [] }))));
    const goHistory = vi.fn();
    render(<Practice kind="metrics" goList={() => {}} goHistory={goHistory} />);
    expect((await screen.findByRole("alert")).textContent).toContain("paused until midnight UTC");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Open History" }));
    expect(goHistory).toHaveBeenCalled();
  });
});
