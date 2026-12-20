import type { Item } from "./api";

/** The fixed sample case on the sign-in page. The server holds the answer key and grades after sign-in. */
export const SAMPLE = {
  title: "Two engineers, three requests",
  context: "Single sign-on blocks two deals and takes 3 weeks. A mobile app takes 12 weeks and has no data behind it. CSV export takes 1 week and has 11 tickets.",
  ask: "What do you do first, and why?",
  items: [
    { id: "a", name: "Single sign-on", detail: "Blocks two open deals and takes 3 weeks." },
    { id: "b", name: "Mobile app", detail: "Takes 12 weeks and has no data behind it." },
    { id: "c", name: "CSV export", detail: "Takes 1 week and has 11 tickets in 90 days." },
  ] as Item[],
};
const KEY = "pm-tutor.sample";
/** An answer written before signing in, waiting to be graded. */
export const pendingSample = (): string => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } };
export const keepSample = (a: string) => { try { a ? localStorage.setItem(KEY, a) : localStorage.removeItem(KEY); } catch { /* storage unavailable */ } };
