import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ReportLink from "../components/Report";
import { fail, stubApi } from "../test-utils";

const saved = (reason: string, pulled: boolean, note = "") => ({ reason, note, pulled, already: false });
const reportSent = (calls: { method: string; path: string; body: unknown }[]) => calls.find((c) => c.method === "POST")?.body;

describe("Report a problem", () => {
  it("sends the reason for a case and offers another one", async () => {
    const calls = stubApi({ "POST /reports": saved("contradiction", true) });
    const another = vi.fn();
    render(<ReportLink at={{ scenario_id: "s1" }} targets={["case"]} label="Report this case" onAnother={another} />);
    await userEvent.click(screen.getByRole("button", { name: "Report this case" }));
    const submit = screen.getByRole("button", { name: "Send report" });
    expect(submit).toHaveProperty("disabled", true);
    expect(screen.queryByRole("button", { name: "The answer key is wrong" })).toBeNull(); // not graded yet
    expect(screen.queryByRole("checkbox")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Facts or numbers contradict" }));
    await userEvent.click(submit);
    expect(await screen.findByRole("status")).toHaveProperty("textContent", expect.stringContaining("won’t be given to anyone else"));
    expect(reportSent(calls)).toEqual({ scenario_id: "s1", target: "case", reason: "contradiction", note: "", include_answer: true });
    await userEvent.click(screen.getByRole("button", { name: "Get another case" }));
    expect(another).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Reported · see what you sent" })).toBeTruthy();
  });

  it("asks what is wrong for something else, and lets the learner leave their answer out", async () => {
    const calls = stubApi({ "POST /reports": saved("other", false, "Odd") });
    render(<ReportLink at={{ grade_id: "g1" }} targets={["feedback", "case"]} label="Report a problem with this" />);
    await userEvent.click(screen.getByRole("button", { name: "Report a problem with this" }));
    await userEvent.click(screen.getByRole("button", { name: "Something else" }));
    expect(screen.getByRole("button", { name: "Send report" })).toHaveProperty("disabled", true);
    await userEvent.type(screen.getByRole("textbox"), "Odd");
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(await screen.findByRole("status")).toHaveProperty("textContent", expect.stringContaining("Something else (Odd)"));
    expect(reportSent(calls)).toMatchObject({ grade_id: "g1", target: "feedback", include_answer: false });
    await userEvent.click(screen.getByRole("button", { name: "The case itself" }));
    expect(screen.getByRole("button", { name: "The answer key is wrong" })).toBeTruthy();
  });

  it("shows what was already reported, from any device", async () => {
    stubApi({ "GET /reports": { reported: { case: saved("repeat", false) } } });
    render(<ReportLink at={{ scenario_id: "s1" }} targets={["case"]} label="Report this case" />);
    await userEvent.click(await screen.findByRole("button", { name: "Reported · see what you sent" }));
    expect(screen.getByRole("status").textContent).toContain("I’ve had this one before");
    expect(screen.queryByRole("button", { name: "Send report" })).toBeNull();
  });

  it("keeps what was written when sending fails, and shows the daily limit", async () => {
    let limited = false;
    stubApi({ "POST /reports": () => {
      if (limited) return fail(429, "You have used today's 5 reports. They reset tomorrow.");
      throw new TypeError("offline");
    } });
    render(<ReportLink at={{ scenario_id: "s1" }} targets={["case"]} label="Report this case" />);
    await userEvent.click(screen.getByRole("button", { name: "Report this case" }));
    await userEvent.click(screen.getByRole("button", { name: "Facts or numbers contradict" }));
    await userEvent.type(screen.getByRole("textbox"), "30 against 48");
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not send");
    expect(screen.getByRole("textbox")).toHaveProperty("value", "30 against 48");
    limited = true;
    await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    expect(await screen.findByText(/today's 5 reports/)).toBeTruthy();
  });
});
