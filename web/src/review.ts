import { PRACTICE_KINDS, type Activity, type Skill } from "./api";
import { daysFrom } from "./lib";

/** The rules behind the weekly and monthly review. All dates are the learner's local days; weeks start on Monday. */
export type Range = "week" | "month";
export type Period = { start: Date; end: Date };

const day = (y: number, m: number, d: number) => new Date(y, m, d);
export const addDays = (d: Date, n: number) => day(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const dayKey = (d: Date) => d.toDateString();
/** Monday = 0. */
export const weekday = (d: Date) => (d.getDay() + 6) % 7;

/** The week or month `back` periods before the one holding `now`. `end` is the first day after it. */
export function period(range: Range, back: number, now = new Date()): Period {
  if (range === "month") return { start: day(now.getFullYear(), now.getMonth() - back, 1), end: day(now.getFullYear(), now.getMonth() - back + 1, 1) };
  const start = addDays(now, -weekday(now) - 7 * back);
  return { start, end: addDays(start, 7) };
}
export function daysIn({ start, end }: Period): Date[] {
  const out: Date[] = [];
  for (let d = start; d < end; d = addDays(d, 1)) out.push(d);
  return out;
}
const within = (a: Activity, p: Period) => { const t = new Date(a.at); return t >= p.start && t < p.end; };
export const inPeriod = (items: Activity[], p: Period) => items.filter((a) => within(a, p));

/** Retakes count: any day with a graded attempt is a practice day. */
export const practiceDays = (items: Activity[]) => new Set(items.map((a) => dayKey(new Date(a.at))));

/** The run of practice days up to today. A day not yet practised does not break it. */
export function streak(days: Set<string>, now = new Date()): number {
  let n = 0;
  for (let d = days.has(dayKey(now)) ? now : addDays(now, -1); days.has(dayKey(d)); d = addDays(d, -1)) n++;
  return n;
}
export function longestRun(days: Set<string>, p: Period): number {
  let best = 0, run = 0;
  for (const d of daysIn(p)) { run = days.has(dayKey(d)) ? run + 1 : 0; best = Math.max(best, run); }
  return best;
}

/** Planned practice days kept. With `soFar`, days still to come (and today, until practised) are left out. */
export function planned(days: Set<string>, weekdays: number[], p: Period, now = new Date(), soFar = false) {
  const today = day(now.getFullYear(), now.getMonth(), now.getDate());
  const due = daysIn(p).filter((d) => weekdays.includes(weekday(d)) && (!soFar || d < today || (dayKey(d) === dayKey(today) && days.has(dayKey(d)))));
  return { done: due.filter((d) => days.has(dayKey(d))).length, total: due.length };
}

const BASELINE = 3;
const MOVED = 0.5;
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
const round1 = (v: number) => Math.round(v * 10) / 10;

export type Change = { skill: string; before: number; after: number; delta: number; cases: number };

/** Skills that moved by half a point or more: the period's average against the last three scores before it.
 * First attempts only, so redoing a case after reading its feedback does not count as improving. */
export function movement(items: Activity[], p: Period): { improved: Change[]; slipped: Change[] } {
  const before = new Map<string, number[]>(), during = new Map<string, number[]>();
  for (const a of [...items].filter((x) => x.first).sort((x, y) => +new Date(x.at) - +new Date(y.at))) {
    const t = new Date(a.at);
    if (t >= p.end) continue;
    const into = t < p.start ? before : during;
    for (const [skill, score] of Object.entries(a.scores)) into.set(skill, [...(into.get(skill) ?? []), score]);
  }
  const all: Change[] = [];
  for (const [skill, scores] of during) {
    const past = before.get(skill);
    if (!past) continue;
    const b = round1(mean(past.slice(-BASELINE))), a = round1(mean(scores));
    all.push({ skill, before: b, after: a, delta: round1(a - b), cases: scores.length });
  }
  return { improved: all.filter((c) => c.delta >= MOVED).sort((x, y) => y.delta - x.delta), slipped: all.filter((c) => c.delta <= -MOVED).sort((x, y) => x.delta - y.delta) };
}

/** Cases of each type first answered in the period, most practised first. */
export function typeCounts(items: Activity[], p: Period) {
  const cases = inPeriod(items, p).filter((a) => a.first);
  return [...PRACTICE_KINDS, { id: "mock_interview", label: "Mock interview" }]
    .map((k) => ({ id: k.id, label: k.label, count: cases.filter((a) => a.type === k.id).length }))
    .sort((a, b) => b.count - a.count);
}

const DUE_AHEAD = 7;
/** Skills due now or within a week, soonest first, each with when in plain words. */
export function dueSoon(skills: Skill[], now = new Date()) {
  return skills.filter((s) => s.evidence > 0 && (s.due || (s.next_review && daysFrom(s.next_review, now) <= DUE_AHEAD)))
    .sort((a, b) => Number(b.due) - Number(a.due) || String(a.next_review).localeCompare(String(b.next_review)))
    .map((skill) => {
      const n = skill.next_review ? daysFrom(skill.next_review, now) : 0;
      const d = addDays(now, n), name = d.toLocaleDateString("en-GB", { weekday: "long" });
      const when = skill.due ? "due now" : n <= 0 ? "due today" : n === 1 ? "due tomorrow" : n < DUE_AHEAD ? `due ${name}` : `due ${name} ${d.getDate()}`;
      return { skill, when };
    });
}
