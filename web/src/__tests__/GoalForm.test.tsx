import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createRef } from "react";
import GoalForm, { GoalFormHandle } from "../components/GoalForm";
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
    expect(calls[0].body).toEqual({ role: "Senior PM", level: "Senior", company_style: "", interview_date: "2027-01-09", focus: "interview", days: [0, 1, 2, 3, 4], minutes: 20 });
  });

  it("sends the chosen company style and keeps a saved one when editing", async () => {
    const calls = stubApi({ "PUT /goal$": saved });
    const a = render(<GoalForm onSaved={() => {}} />);
    await userEvent.type(screen.getByLabelText("Role"), "PM");
    await userEvent.click(screen.getByRole("button", { name: "Startup" }));
    await userEvent.click(screen.getByRole("button", { name: "Save goal" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ company_style: "Startup" });
    a.unmount();
    // a style set some other way, such as through the chat tutor, shows as its own choice and survives a save
    render(<GoalForm initial={{ ...saved.goal, company_style: "Fintech" }} onSaved={() => {}} />);
    expect(screen.getByRole("button", { name: "Fintech" }).getAttribute("aria-pressed")).toBe("true");
    await userEvent.click(screen.getByRole("button", { name: "Save goal" }));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1].body).toMatchObject({ company_style: "Fintech" });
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

  it("sends the chosen practice days and minutes, and keeps at least one day", async () => {
    const calls = stubApi({ "PUT /goal$": saved });
    render(<GoalForm onSaved={() => {}} />);
    await userEvent.type(screen.getByLabelText("Role"), "PM");
    await userEvent.click(screen.getByRole("button", { name: "Saturday" }));
    await userEvent.click(screen.getByRole("button", { name: "Monday" }));
    await userEvent.click(within(screen.getByRole("group", { name: "Minutes a day" })).getByRole("button", { name: "30" }));
    await userEvent.click(screen.getByRole("button", { name: "Save goal" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ days: [1, 2, 3, 4, 5], minutes: 30 });
    for (const d of ["Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]) await userEvent.click(screen.getByRole("button", { name: d }));
    expect(screen.getByRole("button", { name: "Saturday" }).getAttribute("aria-pressed")).toBe("true"); // the last day cannot be switched off
  });

  it("general skills needs no role or date", async () => {
    const calls = stubApi({ "PUT /goal$": saved });
    render(<GoalForm onSaved={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "General skills" }));
    expect(screen.queryByLabelText("Role")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Save goal" }));
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0].body).toMatchObject({ role: "", interview_date: "", focus: "general" });
  });

  it("counts the sessions up to the interview", async () => {
    stubApi({});
    render(<GoalForm onSaved={() => {}} />);
    const d = new Date(); d.setDate(d.getDate() + 14);
    fireEvent.change(screen.getByLabelText(/Interview date/), { target: { value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` } });
    expect(screen.getByText(/About 10 sessions/)).toBeTruthy(); // two weeks of Monday to Friday
  });

  it("auto mode has no buttons, stores changes on leaving, and stores nothing if nothing changed", async () => {
    const calls = stubApi({ "PUT /goal$": saved });
    const ref = createRef<GoalFormHandle>();
    render(<GoalForm ref={ref} auto initial={saved.goal} onSaved={() => {}} />);
    expect(screen.queryByRole("button", { name: "Save goal" })).toBeNull();
    await ref.current!.flush();
    expect(calls).toHaveLength(0);
    await userEvent.click(within(screen.getByRole("group", { name: "Minutes a day" })).getByRole("button", { name: "30" }));
    await ref.current!.flush();
    await ref.current!.flush();
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ minutes: 30 });
  });

  it("auto mode stores on unmount, but not after discard", async () => {
    const calls = stubApi({ "PUT /goal$": saved });
    const a = render(<GoalForm auto initial={saved.goal} onSaved={() => {}} />);
    await userEvent.click(within(screen.getByRole("group", { name: "Minutes a day" })).getByRole("button", { name: "30" }));
    a.unmount();
    await waitFor(() => expect(calls).toHaveLength(1));
    const ref = createRef<GoalFormHandle>();
    const b = render(<GoalForm ref={ref} auto initial={saved.goal} onSaved={() => {}} />);
    await userEvent.click(within(screen.getByRole("group", { name: "Minutes a day" })).getByRole("button", { name: "10" }));
    ref.current!.discard();
    b.unmount();
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toHaveLength(1);
  });
});
