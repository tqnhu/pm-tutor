import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import CaseStrip, { Figures, Story } from "../components/CaseStrip";

const context = "A rival just launched a free plan. About 30% of our customers are small teams.";
const show = () => render(<CaseStrip context={<><Story text={context} /><Figures text={context} /></>} question="Do you respond?" steps={["Say what you would do"]} text={[context]} />);

describe("the case as three panels", () => {
  it("shows the PM, the case's sentences and what is expected", () => {
    show();
    expect(within(screen.getByRole("region", { name: "Where you are" })).getByText("PM")).toBeTruthy();
    const middle = within(screen.getByRole("region", { name: "The context" }));
    expect(middle.getByText("A rival")).toBeTruthy();
    expect(middle.getByText("A rival just launched a free plan.")).toBeTruthy();
    expect(middle.getByRole("group", { name: "Out of 100%" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Your expected actions" })).getByText("Do you respond?")).toBeTruthy();
  });

  it("shows the wording unarranged until it is hidden", async () => {
    show();
    expect(screen.getByText(context)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hide the text" }));
    expect(screen.queryByText(context)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Read as text" }));
    expect(screen.getByText(context)).toBeTruthy();
  });
});
