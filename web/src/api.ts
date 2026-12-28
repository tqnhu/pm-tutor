/** Case types that are one written answer. Stakeholder pushback is a conversation, so it is listed apart. */
export type Kind = "prioritization" | "interview" | "strategy" | "prd" | "critique" | "metrics" | "experiment";
export type PracticeKind = Kind | "pushback";
export const PRACTICE_KINDS: { id: PracticeKind; label: string }[] = [
  { id: "prioritization", label: "Prioritization" }, { id: "interview", label: "Customer interview" },
  { id: "strategy", label: "Strategy" }, { id: "prd", label: "Write a PRD" },
  { id: "critique", label: "Spot the flaw" }, { id: "metrics", label: "Metrics and success" },
  { id: "experiment", label: "Read an experiment" },
  { id: "pushback", label: "Stakeholder pushback" }];
export type Skill = { id: string; name: string; group: string; mastery: number; due: boolean; interview_only: boolean; kind: PracticeKind | "mock";
  evidence: number; last_practiced: string | null; next_review: string | null };
export type Today = { pick: Skill; due: Skill[]; has_goal: boolean;
  /** The daily allowance shared by all learners: "new_paused" lets you finish what you started, "paused" stops the tutor and grading. */
  budget?: "ok" | "new_paused" | "paused" };
import { GONE_HEADER, reportAccount, type Gone } from "./account";
import { idToken } from "./auth";
// The signed-in learner's id (the Firebase uid), set by App once login completes.
export let LEARNER = "me";
export const setLearner = (id: string) => { LEARNER = id; };
async function authHeaders(): Promise<Record<string, string>> {
  const t = await idToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}
/** fetch, noticing a reply that says this account is deleted or being deleted. */
async function request(path: string, init: RequestInit): Promise<Response> {
  const r = await fetch(path, init);
  const gone = r.headers.get(GONE_HEADER) as Gone | null;
  if (gone) reportAccount(gone);
  return r;
}
async function get<T>(path: string): Promise<T> {
  const r = await request(path, { headers: await authHeaders() });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json();
}
export const getSkills = () => get<{ skills: Skill[] }>(`/api/learners/${LEARNER}/skills`).then((d) => d.skills);
export const getToday = () => get<Today>(`/api/learners/${LEARNER}/today`);
export async function chat(text: string): Promise<string> {
  const r = await request(`/api/learners/${LEARNER}/chat`, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error(r.status === 503 ? "The tutor model is not configured on the server yet." : `${r.status}`);
  return (await r.json()).reply;
}

export type Item = { id: string; name: string; detail: string };
/** One row of an experiment's results: shares in percent, differences in percentage points. */
export type ExpRow = { name: string; old: number; new: number; diff: number; low: number; high: number };
export type ExpMetric = ExpRow & { role: "main" | "must_not_fall" | "must_not_rise"; limit: number };
export type ExpKey = { decision?: string; why?: string; notes?: { metric: string; text: string; decides: boolean }[] };
export type Case = { scenario_id: string; type: Kind; focus_skill: string; difficulty: string;
  public: { for_job?: boolean; title: string; context?: string; items?: Item[]; situation?: string; persona_intro?: string;
    question?: string; request?: string; intro?: string; artifact?: string; change?: string;
    people?: string; groups?: number[]; planned?: number; days?: number; ran?: number; metrics?: ExpMetric[]; split?: (ExpRow & { groups: number[] })[] };
  retake?: { of: string; attempt_no: number; title: string }; version?: number;
  /** Set while editing a graded answer: what the grader said about it. */
  revision?: { tips: { skill: string; name: string; score: number; reason: string }[] } };
export type Score = { skill: string; name: string; score: number; quote: string; reason: string; before: number; first?: boolean; after: number; next_review_in_days: number };
export type Result = { grade_id?: string; type: Kind; feedback: string; scores: Score[];
  answer_key: { top3?: string[]; rationale?: string; underlying_problem?: string; stated_request?: string;
    strong_points?: string[]; pitfalls?: string[]; flaws?: { flaw: string; why: string }[]; fix_ideas?: string[] } & ExpKey; coach_asks?: number;
  retake?: { attempt_no: number; first: Record<string, number>; previous: Record<string, number> };
  revision?: { before: Record<string, number> } };
async function post<T>(path: string, body?: unknown): Promise<T> {
  const r = await request(path, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) {
    let detail = "";
    try { detail = (await r.json()).detail; } catch { /* not json */ }
    throw Object.assign(new Error(detail || (r.status === 503 ? "The tutor model is not configured on the server yet." : `${r.status} ${r.statusText}`)), { status: r.status });
  }
  return r.json();
}
export const newCase = (kind: Kind, how: { personal?: boolean; ready?: boolean } = {}) =>
  post<Case>(`/api/learners/${LEARNER}/practice/case?kind=${kind}${how.personal ? "&personal=true" : ""}${how.ready ? "&ready=true" : ""}`);
export const readJobAd = (text: string) => post<{ job: JobBrief; level: string }>(`/api/learners/${LEARNER}/goal/job-ad`, { text });
export const askCustomer = (sid: string, question: string) => post<{ answer: string; questions_left: number }>(`/api/learners/${LEARNER}/practice/${sid}/ask`, { question });
export const retakeCase = (gradeId: string) => post<Case>(`/api/learners/${LEARNER}/practice/retake/${gradeId}`);
export const reviseCase = (sid: string) => post<Case>(`/api/learners/${LEARNER}/practice/${sid}/revise`);
export type Difference = { skill: string; name: string; point: string; quote: string };
export type Comparison = { title: string; model_answer: string; your_answer: string; differences: Difference[] };
export const modelAnswer = (gradeId: string) => post<Comparison>(`/api/learners/${LEARNER}/grades/${gradeId}/model-answer`);
export const submitAnswer = (sid: string, answer: string) => post<Result>(`/api/learners/${LEARNER}/practice/${sid}/submit`, { answer });

export type Gain = { skill: string; name: string; first: number; latest: number; delta: number; cases: number };
export type Progress = { gains?: Gain[]; skills: Skill[]; mocks: Record<string, number>; sessions_week: number; sessions_30d: number; due: Skill[]; strongest: Skill | null };
export type HistoryScore = { skill: string; name: string; score: number; quote: string; reason: string };
export type Attempt = { no: number; id: string; at: string | null; avg: number; scores: Record<string, number>; detail: boolean; revision?: boolean };
export type HistoryItem = { id: string; at: string | null; type: string; title: string; feedback: string; scores: HistoryScore[]; coach_asks?: number; compared?: boolean;
  attempt_no?: number; attempts?: Attempt[]; full?: (HistoryItem & { no: number })[]; first_avg?: number; can_retake?: boolean; max_attempts?: number };
export type Goal = { role: string; level: string; company_style: string; interview_date: string;
  focus?: "interview" | "general"; days?: number[]; minutes?: number; job?: JobBrief | null };
/** What was taken from a job ad: skill areas with the words they came from, and topics. The ad itself is not kept. */
export type JobBrief = { title: string; areas: { id: string; quote: string }[]; topics: string[] };
/** The areas an ad can ask for, by skill prefix, and the case type that trains each. */
export const JOB_AREAS: Record<string, { name: string; kind: PracticeKind; day: string }> = {
  prio: { name: "Prioritization", kind: "prioritization", day: "Prioritization case" },
  disc: { name: "Customer discovery", kind: "interview", day: "Customer interview" },
  str: { name: "Strategy", kind: "strategy", day: "Strategy case" },
  prd: { name: "PRD writing", kind: "prd", day: "PRD case" },
  crit: { name: "Spotting flaws", kind: "critique", day: "Spot the flaw" },
  stk: { name: "Stakeholders", kind: "pushback", day: "Stakeholder pushback" },
  met: { name: "Metrics", kind: "metrics", day: "Metrics case" },
  exp: { name: "Experiments", kind: "experiment", day: "Experiment case" },
};
export const DEFAULT_DAYS = [0, 1, 2, 3, 4]; // Monday = 0
export type GoalState = { goal: Goal | null; days_left: number | null; crunch_days: number };
export const getProgress = () => get<Progress>(`/api/learners/${LEARNER}/progress`);
export const getHistory = () => get<{ sessions: HistoryItem[] }>(`/api/learners/${LEARNER}/history`).then((d) => d.sessions);
/** One graded attempt. `first` is false for a retake. */
export type Activity = { at: string; type: string; first: boolean; scores: Record<string, number> };
export const getActivity = () => get<{ attempts: Activity[] }>(`/api/learners/${LEARNER}/activity`).then((d) => d.attempts);
export type TutorReply = { action: "ask" | "explain" | "skills" | "suggest"; text: string;
  items: { kind: PracticeKind | "mock"; why: string }[]; skills: { name: string; kind: PracticeKind | "mock"; mastery: number; practised: boolean }[] };
export const askTutor = (messages: { role: "user" | "tutor"; text: string }[]) => post<TutorReply>(`/api/learners/${LEARNER}/tutor`, { messages });
export const getGoal = () => get<GoalState>(`/api/learners/${LEARNER}/goal`);
async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await request(path, { method, headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) {
    let detail = "";
    try { detail = (await r.json()).detail; } catch { /* not json */ }
    throw new Error(detail || `${r.status} ${r.statusText}`);
  }
  return r.json();
}
export const deleteGoal = () => send<GoalState>("DELETE", `/api/learners/${LEARNER}/goal`);
export const putGoal = (g: { role: string; level: string; company_style: string; interview_date: string; focus: "interview" | "general"; days: number[]; minutes: number; job?: JobBrief | null }) => send<GoalState>("PUT", `/api/learners/${LEARNER}/goal`, g);

export type MockKind = "behavioral" | "product_sense" | "metrics" | "strategy";
export const MOCK_KINDS: { id: MockKind; label: string }[] = [
  { id: "behavioral", label: "Behavioral" }, { id: "product_sense", label: "Product sense" },
  { id: "metrics", label: "Metrics" }, { id: "strategy", label: "Strategy" }];
export type MockStart = { version?: number; scenario_id: string; public: { kind: MockKind; role: string; level: string; setting: string; opening_question: string }; answers_left: number };
export type MockStep = { done: boolean; interviewer: string; answers_left: number };
export type MockResult = { grade_id?: string; kind: MockKind | "pushback"; feedback: string; transcript: { q: string; a: string }[]; scores: Score[] };
export const startMock = (kind: MockKind) => post<MockStart>(`/api/learners/${LEARNER}/mock?kind=${kind}`);
export const mockAnswer = (sid: string, answer: string, turn: number) => post<MockStep>(`/api/learners/${LEARNER}/mock/${sid}/answer`, { answer, turn });
export const finishMock = (sid: string) => post<MockResult>(`/api/learners/${LEARNER}/mock/${sid}/finish`);

export type PushStart = { version?: number; scenario_id: string; answers_left: number;
  public: { title: string; stakeholder_name: string; stakeholder_role: string; situation: string; opening_message: string; for_job?: boolean } };
export const startPushback = (personal = false) => post<PushStart>(`/api/learners/${LEARNER}/pushback${personal ? "?personal=true" : ""}`);

export const submitSample = (answer: string) => post<Result>(`/api/learners/${LEARNER}/practice/sample`, { answer });

export type CoachPhase = "case" | "feedback" | "plan";
export type CoachMsg = { role: "user" | "assistant"; content: string };
export type CoachThread = { messages: CoachMsg[]; asks: number; left_today: number; locked: string | null; phase: CoachPhase };
export type CoachAnswer = { reply: string; hint: 1 | 2 | null; asks: number; left_today: number; phase: CoachPhase };
export const getCoach = (sid?: string) => get<CoachThread>(`/api/learners/${LEARNER}/coach${sid ? `?sid=${encodeURIComponent(sid)}` : ""}`);
export const askCoach = (b: { text: string; sid?: string; draft?: string; plan?: string }) => post<CoachAnswer>(`/api/learners/${LEARNER}/coach`, b);

/** An unfinished case as the server holds it. */
export type Work = { slot: string; sid: string; type: string; version: number; writer: string;
  draft: { picks?: string[]; why?: string; parts?: string[]; summarising?: boolean; reply?: string; elapsed?: number; paused?: boolean; auto?: boolean };
  public: unknown; turns: { q: string; a: string }[]; difficulty?: string; focus_skill?: string; retake?: Case["retake"]; revision?: Case["revision"];
  pending?: string; done?: boolean; questions_left?: number };
export const getWork = () => get<{ items: Work[] }>(`/api/learners/${LEARNER}/work`).then((d) => d.items);
/** The new version, or null when the server holds something newer. `keepalive` lets the save finish as the app closes. */
export async function saveWork(slot: string, body: { sid: string; base: number; writer: string; draft: object; meta?: object }): Promise<number | null> {
  const r = await request(`/api/learners/${LEARNER}/work/${slot}`, { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: JSON.stringify(body) });
  if (r.status === 409) return null;
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return (await r.json()).version;
}
export const deleteWork = (slot: string, sid: string) => send<unknown>("DELETE", `/api/learners/${LEARNER}/work/${slot}?sid=${encodeURIComponent(sid)}`);

export type ReportTarget = "case" | "feedback" | "model_answer" | "conversation";
export type Reported = Partial<Record<ReportTarget, { reason: string; note: string; pulled: boolean }>>;
/** A case in progress is named by its scenario, a graded one by its grade. */
export type ReportRef = { scenario_id?: string; grade_id?: string };
export const getReported = (at: ReportRef) => get<{ reported: Reported }>(`/api/learners/${LEARNER}/reports?${new URLSearchParams(at as Record<string, string>)}`).then((d) => d.reported ?? {});
export const sendReport = (body: ReportRef & { target: ReportTarget; reason: string; note: string; include_answer: boolean }) =>
  post<{ reason: string; note: string; pulled: boolean; already: boolean }>(`/api/learners/${LEARNER}/reports`, body);

/** Delete everything about the signed-in learner. Needs a sign-in from the last few minutes. */
export async function deleteAccount(): Promise<void> {
  const r = await request(`/api/learners/${LEARNER}/delete-account`, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: JSON.stringify({ confirm: "delete" }) });
  if (r.ok) return;
  let detail = "";
  try { detail = (await r.json()).detail; } catch { /* not json */ }
  throw Object.assign(new Error(detail || `${r.status} ${r.statusText}`), { status: r.status, gone: r.headers.get(GONE_HEADER) ?? undefined });
}
