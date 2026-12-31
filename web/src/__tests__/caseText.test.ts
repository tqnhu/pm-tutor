import { describe, expect, it } from "vitest";
import { actor, counts, duration, efforts, figureParts, personName, sentences, shares, versus } from "../caseText";

describe("reading a case's own words", () => {
  const prd = "No-show rate is 14% on bookings. We have not asked customers why they miss appointments. Engineering estimates reminders take two weeks.";

  it("splits sentences without breaking a decimal", () => expect(sentences("Churn is 2.1% a month. A rival is free.")).toEqual(["Churn is 2.1% a month.", "A rival is free."]));

  it("names an actor only when the sentence opens with one", () => {
    expect(sentences(prd).map(actor)).toEqual(["", "", "Engineering"]);
    expect(actor("Our sales team reports two lost deals.")).toBe("Sales team");
    expect(actor("About 30% of our customers are under 5 people.")).toBe("Customers");
    expect(actor("A rival just launched a free plan.")).toBe("A rival");
    expect(actor("Single sign-on blocks two deals.")).toBe("");
  });

  it("sets two figures side by side and names them when both are named", () => {
    expect(versus("Variant B converted at 5.2% versus 4.1% for variant A.")).toEqual([{ label: "Variant B", pct: 5.2 }, { label: "Variant A", pct: 4.1 }]);
    expect(versus("Retention went 40% vs 35%.")).toEqual([{ label: "", pct: 40 }, { label: "", pct: 35 }]);
    expect(versus(prd)).toEqual([]);
  });

  it("keeps each single percentage with the words that state it", () => {
    expect(shares("The average order is 24 dollars and 3% of orders are refunded.")).toEqual([{ label: "3% of orders are refunded", pct: 3 }]);
    expect(shares("We have 1,800 teams and 2.1% monthly churn.")).toEqual([{ label: "2.1% monthly churn", pct: 2.1 }]);
    expect(shares("Revenue grew 250% last year.")).toEqual([]);
  });

  it("compares the time each item takes only when all state it in one unit", () => {
    const items = [{ name: "A", detail: "Takes 3 weeks." }, { name: "B", detail: "Takes 1 week and has 11 tickets in 90 days." }];
    expect(efforts(items).map((e) => [e.name, e.value, e.unit])).toEqual([["A", 3, "week"], ["B", 1, "week"]]);
    expect(efforts([items[0]!, { name: "C", detail: "Takes 2 months." }])).toEqual([]);
    expect(efforts([items[0]!, { name: "D", detail: "No estimate." }])).toEqual([]);
  });

  it("takes a name only from an introduction", () => {
    expect(personName("Dana, 38, two kids.")).toBe("Dana");
    expect(personName("A busy parent.")).toBe("");
  });

  it("marks figures, leaving names with digits alone", () => {
    expect(figureParts("Our B2B tool has 1,800 teams and 2.1% churn in Q3.").filter((_, i) => i % 2)).toEqual(["1,800", "2.1%"]);
    expect(figureParts("Two kids and 19 dollars.").filter((_, i) => i % 2)).toEqual(["Two kids", "19 dollars"]);
  });

  it("draws only what is short enough to count", () => {
    expect(duration("Takes two weeks.")).toEqual({ value: 2, unit: "week" });
    expect(duration("It has 11 tickets in 90 days.")).toBeNull();
    expect(counts("Three customers asked.")).toEqual([{ value: 3, what: "customers", person: true }]);
    expect(counts("It has 11 tickets and two lost deals.").map((c) => c.value)).toEqual([11, 2]);
    expect(counts("A plan for teams under 5 engineers.")).toEqual([]);
  });
});
