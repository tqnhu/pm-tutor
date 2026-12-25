import { JOB_AREAS, PracticeKind, MOCK_KINDS, type MockKind, type Skill } from "./api";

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

/** True when the last three attempts of a case are within half a point of each other: more retakes teach little. */
export function plateaued(avgs: number[]): boolean {
  if (avgs.length < 4) return false;
  const last = avgs.slice(-3);
  return Math.max(...last) - Math.min(...last) <= 0.5;
}

export type PlanDay = { date: Date; label: string; note: string; kind: "mock" | "skill" | "case" | "rest" | "review" | "day"; today: boolean; mock?: MockKind;
  /** Set on days taken from the job ad: the case type to open and the skill area it came from. */
  practice?: PracticeKind; area?: string; ad?: boolean };

/** The mock that fits a skill area asked for by a job ad. */
const MOCK_FOR_AREA: Record<string, MockKind> = { met: "metrics", str: "strategy" };

/** Skills with a better home than a behavioral mock. */
const MOCK_FOR: Record<string, MockKind> = {
  "int.product_sense": "product_sense", "met.primary_metric": "metrics", "met.guardrail": "metrics", "met.proof_wrong": "metrics" };
const SKILL_DROPS_AT = 80; // above this a skill is strong enough to leave out of the plan

/** A countdown that follows the learner's scores. Due skills come first, then the weakest; skills already above
 * 80% drop out. Every third working day is a mock, rotating through the kinds tried least. A rest day follows
 * every three days, then a light review the day before and the interview itself. Each day says why it is there.
 * Deterministic from its inputs, and nothing is stored: it moves as the scores move. */
export function buildPlan(interviewDate: string, skills: Skill[], mocks: Record<string, number>, now = new Date(), days?: number[], ad: { all: Skill[]; areas: string[] } = { all: [], areas: [] }): PlanDay[] {
  const today = startOfDay(now), end = parseDay(interviewDate);
  const total = Math.round((end.getTime() - today.getTime()) / DAY);
  const need = skills.filter((s) => s.mastery < SKILL_DROPS_AT);
  const order = [...(need.length ? need : skills)].sort((a, b) => Number(b.due) - Number(a.due) || a.mastery - b.mastery);
  // the ad's areas, each at its weakest skill: due first, then weakest; strong areas drop out like strong skills
  const asked = ad.areas.flatMap((id) => {
    const mine = ad.all.filter((s) => s.id.startsWith(`${id}.`)).sort((a, b) => Number(b.due) - Number(a.due) || a.mastery - b.mastery);
    return mine.length && JOB_AREAS[id] ? [{ id, skill: mine[0], strong: mine.every((s) => s.mastery >= SKILL_DROPS_AT) }] : [];
  });
  const cases = (asked.some((a) => !a.strong) ? asked.filter((a) => !a.strong) : asked)
    .sort((a, b) => Number(b.skill.due) - Number(a.skill.due) || a.skill.mastery - b.skill.mastery);
  const fits = new Set(ad.areas.map((id) => MOCK_FOR_AREA[id]).filter(Boolean));
  const kinds = [...MOCK_KINDS].sort((a, b) => Number(fits.has(b.id)) - Number(fits.has(a.id)) || (mocks[a.id] ?? 0) - (mocks[b.id] ?? 0));
  const weakest = order[0];
  const out: PlanDay[] = [];
  let work = 0, nextSkill = 0, nextMock = 0, nextCase = 0, others = 0;
  for (let i = 0; i <= total; i++) {
    const date = new Date(today.getTime() + i * DAY), t = i === 0;
    if (i === total) { out.push({ date, label: "Interview day", note: "", kind: "day", today: t }); continue; }
    if (i === total - 1 && total > 1) { out.push({ date, label: "Light review", note: "no new material", kind: "review", today: t }); continue; }
    if (days && !days.includes((date.getDay() + 6) % 7)) { out.push({ date, label: "Rest", note: "not a practice day", kind: "rest", today: t }); continue; }
    if (!days && i % 4 === 3) { out.push({ date, label: "Rest", note: "", kind: "rest", today: t }); continue; }
    if (work++ % 3 === 1 || !order.length) {
      const k = kinds[nextMock++ % kinds.length], tried = mocks[k.id] ?? 0;
      out.push({ date, label: `Mock: ${k.label}`, note: tried === 0 ? "not tried yet" : weakest && weakest.evidence > 0 ? `weakest area: ${weakest.name.toLowerCase()}` : `tried ${tried} time${tried === 1 ? "" : "s"}`, kind: "mock", today: t, mock: k.id, ...(fits.has(k.id) ? { ad: true } : {}) });
    } else if (cases.length && others++ % 2 === 0) {
      // the days that are not mocks alternate between the ad's cases and the interview skills
      const a = cases[nextCase++ % cases.length], s = a.skill;
      out.push({ date, label: JOB_AREAS[a.id].day, note: s.evidence === 0 ? "not practised yet" : `${shortSkill(s.name)} · ${s.mastery}%`, kind: "case", today: t, practice: JOB_AREAS[a.id].kind, area: a.id, ad: true });
    } else {
      const s = order[nextSkill % order.length], pass = Math.floor(nextSkill++ / order.length);
      const why = s.due ? "due now" : s.evidence === 0 ? "not practised yet" : "weakest first";
      out.push({ date, label: s.name, note: s.evidence === 0 ? "not practised yet" : pass > 0 ? `second pass · ${s.mastery}%` : `${s.mastery}% · ${why}`, kind: "skill", today: t, mock: MOCK_FOR[s.id] ?? "behavioral" });
    }
  }
  return out;
}

/** "Interview: Concrete specifics" -> "concrete specifics". Drops a group prefix and lowercases a plain first word (acronyms stay). */
export function shortSkill(name: string): string {
  const s = name.includes(": ") ? name.slice(name.indexOf(": ") + 2) : name;
  return /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s;
}

/** A result headline taken from the scores: the strongest skill and the one to work on. */
export function scoreHeadline(scores: { name: string; score: number }[]): string {
  if (scores.length === 0) return "";
  const hi = scores.reduce((a, b) => (b.score > a.score ? b : a));
  const lo = scores.reduce((a, b) => (b.score < a.score ? b : a));
  if (scores.length === 1) return `${scores[0].name}: ${scores[0].score} of 5.`;
  if (hi.score === lo.score) return `Even across all ${scores.length} skills.`;
  return `Strongest: ${shortSkill(hi.name)}. Work on: ${shortSkill(lo.name)}.`;
}

/** How many practice sessions fit between today and the interview on the chosen weekdays (Monday = 0). */
export function sessionsBetween(interviewDate: string, days: number[], now = new Date()): number {
  const today = startOfDay(now), total = Math.round((parseDay(interviewDate).getTime() - today.getTime()) / DAY);
  let n = 0;
  for (let i = 0; i < total; i++) if (days.includes((new Date(today.getTime() + i * DAY).getDay() + 6) % 7)) n++;
  return n;
}

/** Why this skill: only a measured skill has a mastery figure to quote. */
export const pickLine = (s: { evidence: number; due: boolean; mastery: number }) =>
  s.evidence === 0 ? "You have not practised this yet, so it is a good place to begin."
    : `${s.due ? "Due now, and your" : "Your"} lowest skill, at ${s.mastery}%.`;
