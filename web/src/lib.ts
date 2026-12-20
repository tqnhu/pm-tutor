import type { Skill } from "./api";

const DAY = 86400000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const fmtDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
/** "Interview on Jan 9" style date from an ISO yyyy-mm-dd string, read as a local date. */
export const parseDay = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };

/** Whole days from today to an ISO timestamp (negative when past). */
export function daysFrom(iso: string, now = new Date()): number {
  return Math.round((startOfDay(new Date(iso)).getTime() - startOfDay(now).getTime()) / DAY);
}
export function ago(iso: string | null, now = new Date()): string {
  if (!iso) return "Not practised yet";
  const n = -daysFrom(iso, now);
  return n <= 0 ? "Last practised today" : n === 1 ? "Last practised yesterday" : `Last practised ${n} days ago`;
}
export function nextReview(s: Skill, now = new Date()): string {
  if (s.due || !s.next_review) return "";
  const n = daysFrom(s.next_review, now);
  return n <= 0 ? "" : `Next review in ${n} day${n === 1 ? "" : "s"}.`;
}

export type PlanDay = { date: Date; label: string; kind: "mock" | "skill" | "rest" | "review" | "day"; today: boolean };

/** A suggested countdown: a mock interview every few days, the weakest interview skills in between,
 * a rest day after every three, a light review the day before and the interview itself last.
 * Deterministic from the date and the skill order, so it is the same on every visit. */
export function buildPlan(interviewDate: string, weakestFirst: string[], now = new Date()): PlanDay[] {
  const today = startOfDay(now), end = parseDay(interviewDate);
  const total = Math.round((end.getTime() - today.getTime()) / DAY);
  const cycle = ["Mock interview", ...weakestFirst.slice(0, 2), "Mock interview", ...weakestFirst.slice(2, 4)];
  const out: PlanDay[] = [];
  let n = 0;
  for (let i = 0; i <= total; i++) {
    const date = new Date(today.getTime() + i * DAY);
    let label: string, kind: PlanDay["kind"];
    if (i === total) { label = "Interview day"; kind = "day"; }
    else if (i === total - 1 && total > 1) { label = "Light review"; kind = "review"; }
    else if (i % 4 === 3) { label = "Rest"; kind = "rest"; }
    else { label = cycle[n++ % cycle.length]; kind = label === "Mock interview" ? "mock" : "skill"; }
    out.push({ date, label, kind, today: i === 0 });
  }
  return out;
}
