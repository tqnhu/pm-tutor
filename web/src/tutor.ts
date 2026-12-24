/** Ask the tutor: the exercises it can suggest, and the conversation and session plan. Both are kept in memory
 * only, for this learner, so they stay on this device and are gone after a reload. */
import { LEARNER, MOCK_KINDS, PRACTICE_KINDS, type Activity, type PracticeKind, type TutorReply } from "./api";
import { suggestedFor } from "./timer";

export type Exercise = PracticeKind | "mock";
export const MAX_MESSAGES = 8;

const BLURB: Record<Exercise, string> = {
  prioritization: "Rank requests and defend the order.", interview: "Interview a simulated customer.",
  strategy: "Choose where to play and why.", prd: "Draft a short spec from a brief.", critique: "Find what is wrong in a plan.",
  metrics: "Say how you would know it worked.", experiment: "Decide whether to ship from the results.",
  pushback: "Hold your ground with someone who disagrees.", mock: `${MOCK_KINDS.length} kinds of mock, scored at the end.`,
};
export const EXERCISES: { id: Exercise; label: string }[] = [...PRACTICE_KINDS, { id: "mock", label: "Mock interview" }];
export const exerciseName = (k: Exercise) => EXERCISES.find((x) => x.id === k)?.label ?? k;
export const blurb = (k: Exercise) => BLURB[k];
export const minutesFor = (k: Exercise) => (k === "pushback" ? 10 : k === "mock" ? 15 : suggestedFor(k));

export type Turn = { role: "user"; text: string } | ({ role: "tutor" } & TutorReply);
export type Session = { items: Exercise[]; since: string };

type State = { learner: string; turns: Turn[]; session: Session | null };
let state: State = { learner: "", turns: [], session: null };
const mine = () => (state.learner === LEARNER ? state : (state = { learner: LEARNER, turns: [], session: null }));

export const savedTurns = () => mine().turns;
export const keepTurns = (turns: Turn[]) => { mine().turns = turns; };
/** A plan is for the day it was made. */
export const savedSession = () => { const s = mine().session; return s && new Date(s.since).toDateString() === new Date().toDateString() ? s : null; };
export const startSession = (items: Exercise[]) => { mine().session = items.length > 1 ? { items, since: new Date().toISOString() } : null; };
export const forgetTutor = () => { state = { learner: "", turns: [], session: null }; };

/** What is left of the session: an exercise counts once a case of its type has been graded since the plan began. */
export function progressOf(session: Session, activity: Activity[]) {
  const since = Date.parse(session.since);
  const done = (k: Exercise) => activity.some((a) => a.type === (k === "mock" ? "mock_interview" : k) && Date.parse(a.at) >= since);
  const left = session.items.filter((k) => !done(k));
  return { total: session.items.length, done: session.items.length - left.length, next: left[0] ?? null };
}
