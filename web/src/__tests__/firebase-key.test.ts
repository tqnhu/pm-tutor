import { describe, expect, it } from "vitest";
// @ts-expect-error plain Node script, no types
import { keyProblem } from "../../scripts/firebase-key.mjs";

const good = "AIza" + "x".repeat(35);
const answer = (status: number, body = "") => async () => new Response(body, { status });

describe("Firebase API key check", () => {
  it.each(["\n1:225558408167:web:abc", "AIzaSyBW" + "•".repeat(31), good + "\n", ""])("rejects %j", async (key) => {
    expect(await keyProblem(key, answer(200))).toContain("not a web API key");
  });
  it("rejects a key Google does not accept", async () => {
    expect(await keyProblem(good, answer(400, "API key not valid. Please pass a valid API key."))).toContain("not valid");
  });
  it("accepts a good key, a referrer-restricted one, and an unreachable Google", async () => {
    expect(await keyProblem(good, answer(200))).toBeNull();
    expect(await keyProblem(good, answer(403))).toBeNull();
    expect(await keyProblem(good, async () => { throw new Error("offline"); })).toBeNull();
  });
});
