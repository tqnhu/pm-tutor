import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import CaseSheet from "../components/CaseSheet";
import { lines } from "../caseText";

const context = "A rival just launched a free plan. About 30% of our customers are small teams.\nEngineering estimates a reply takes two weeks.";
const show = () => render(<CaseSheet text={lines(context)} question="Do you respond?" steps={["Say what you would do"]} />);

describe("the case drawn on its own words", () => {
  it("keeps every sentence once and draws people and figures beside them", () => {
    show();
    const story = screen.getByRole("region", { name: "The case" });
    expect(Array.from(story.querySelectorAll(".said p")).map((p) => p.textContent).join(" ")).toBe(context.replace("\n", " "));
    expect(Array.from(story.querySelectorAll(".whom b")).map((b) => b.textContent)).toEqual(["A rival", "Customers", "Engineering"]);
    expect(Array.from(story.querySelectorAll(".fig")).map((b) => b.textContent)).toEqual(["30%", "two weeks"]);
    expect(story.querySelectorAll(".bartrack")).toHaveLength(1);
    expect(story.querySelectorAll(".blocks i.on")).toHaveLength(2);
    expect(within(screen.getByRole("region", { name: "Your task" })).getByText("Do you respond?")).toBeTruthy();
  });

  it("leaves only the text when the drawings are hidden", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Hide the drawings" }));
    const story = screen.getByRole("region", { name: "The case" });
    expect(story.querySelector(".whom, .drawing, .fig")).toBeNull();
    expect(within(story).getByText("A rival just launched a free plan.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Show the drawings" }));
    expect(story.querySelector(".whom")).toBeTruthy();
  });
});
