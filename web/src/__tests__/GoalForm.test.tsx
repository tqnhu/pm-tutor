import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import GoalForm from "../components/GoalForm";
import { fail, stubApi } from "../test-utils";

const saved = { goal: { role: "Senior PM", level: "Senior", company_style: "", interview_date: "2027-01-09" }, days_left: 20, crunch_days: 14 };

describe("GoalForm", () => {
  it("cannot save without a role", () => {
    stubApi({});
    render(<GoalForm onSaved={() => {}} />);
    expect((screen.getByRole("button", { name: "Save goal" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends the chosen level, role and date, then reports it saved", async () => {
    const calls = stubApi({ "PUT /goal$": saved });
    const onSaved = vi.fn();
    render(<GoalForm onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText("Role"), "Senior PM");
    await userEvent.click(screen.getByRole("button", { name: "Senior" }));
    fireEvent.change(screen.getByLabelText(/Interview date/), { target: { value: "2027-01-09" } });
    await userEvent.click(screen.getByRole("button", { name: "Save goal" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toEqual({ role: "Senior PM", level: "Senior", interview_date: "2027-01-09" });
  });

  it("shows the server's reason and does not report saved when it is refused", async () => {
    stubApi({ "PUT /goal$": fail(422, "interview_date is in the past") });
    const onSaved = vi.fn();
    render(<GoalForm onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText("Role"), "PM");
    await userEvent.click(screen.getByRole("button", { name: "Save goal" }));
    expect((await screen.findByRole("alert")).textContent).toBe("interview_date is in the past");
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("starts from an existing goal and offers a way out", async () => {
    stubApi({});
    const onSkip = vi.fn();
    render(<GoalForm initial={saved.goal} onSaved={() => {}} onSkip={onSkip} skipLabel="Cancel" />);
    expect((screen.getByLabelText("Role") as HTMLInputElement).value).toBe("Senior PM");
    expect(screen.getByRole("button", { name: "Senior" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onSkip).toHaveBeenCalled();
  });
});
