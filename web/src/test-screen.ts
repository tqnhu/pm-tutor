/** Stands in for the browser's width queries, so a test can choose the layout and change it mid-test. */
const listeners = new Set<() => void>();
let width = 390;
export function setScreen(screen: "phone" | "desktop") {
  width = screen === "desktop" ? 1280 : 390;
  window.matchMedia = (query: string) => ({
    media: query,
    get matches() { const m = /(min|max)-width:\s*(\d+)px/.exec(query); return !!m && (m[1] === "min" ? width >= +m[2] : width <= +m[2]); },
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  }) as unknown as MediaQueryList;
  listeners.forEach((f) => f());
}
