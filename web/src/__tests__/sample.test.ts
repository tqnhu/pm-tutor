import { beforeEach, describe, expect, it } from "vitest";
import { keepSample, pendingSample, SAMPLE } from "../sample";

describe("pending sample answer", () => {
  beforeEach(() => localStorage.clear());
  it("is empty until one is kept, then survives, then clears", () => {
    expect(pendingSample()).toBe("");
    keepSample("CSV export first");
    expect(pendingSample()).toBe("CSV export first");
    keepSample("");
    expect(pendingSample()).toBe("");
  });
  it("has the three requests the server's answer key refers to", () => {
    expect(SAMPLE.items.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });
});
