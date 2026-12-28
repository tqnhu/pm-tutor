import { describe, expect, it } from "vitest";
// eslint-disable-next-line @typescript-eslint/ban-ts-comment -- node types are only present through a dependency
// @ts-ignore -- node's fs: vitest runs in node, and the app's tsconfig has no node types
import { readFileSync } from "node:fs";
import { DESKTOP } from "../layout/useIsDesktop";

const css = (name: string): string => readFileSync(`src/styles/${name}.css`, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").trim();
const widthQueries = (s: string) => s.match(/@media[^{]*width[^{]*/g)?.map((q) => q.trim()) ?? [];
/** True when the first block opened in the file is also the one that closes it. */
const oneBlock = (s: string) => {
  let depth = 0;
  for (let i = s.indexOf("{"); i < s.length; i++) {
    depth += s[i] === "{" ? 1 : s[i] === "}" ? -1 : 0;
    if (depth === 0) return i === s.length - 1;
  }
  return false;
};

describe("the phone and desktop styles stay apart", () => {
  it("shared styles have no width queries", () => expect(widthQueries(css("base"))).toEqual([]));
  it.each([["phone", "@media (max-width: 899px)"], ["desktop", "@media (min-width: 900px)"]])("%s styles sit inside their one query", (name, query) => {
    const s = css(name);
    expect(widthQueries(s)).toEqual([query]);
    expect(s.startsWith(query)).toBe(true);
    expect(oneBlock(s)).toBe(true);
  });
  it("switches layout where the styles do", () => expect(DESKTOP).toBe("(min-width: 900px)"));
});
