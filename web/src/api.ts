export type Skill = { id: string; name: string; group: string; mastery: number; due: boolean; interview_only: boolean };
export type Today = { pick: Skill; due: Skill[]; has_goal: boolean };
import { idToken } from "./auth";
// The signed-in learner's id (the Firebase uid), set by App once login completes.
export let LEARNER = "me";
export const setLearner = (id: string) => { LEARNER = id; };
async function authHeaders(): Promise<Record<string, string>> {
  const t = await idToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}
async function get<T>(path: string): Promise<T> {
  const r = await fetch(path, { headers: await authHeaders() });
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json();
}
export const getSkills = () => get<{ skills: Skill[] }>(`/api/learners/${LEARNER}/skills`).then((d) => d.skills);
export const getToday = () => get<Today>(`/api/learners/${LEARNER}/today`);
export async function chat(text: string): Promise<string> {
  const r = await fetch(`/api/learners/${LEARNER}/chat`, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error(r.status === 503 ? "The tutor model is not configured on the server yet." : `${r.status}`);
  return (await r.json()).reply;
}

export type Item = { id: string; name: string; detail: string };
export type Kind = "prioritization" | "interview";
export type Case = { scenario_id: string; type: Kind; focus_skill: string; difficulty: string;
  public: { title: string; context?: string; items?: Item[]; situation?: string; persona_intro?: string } };
export type Score = { skill: string; name: string; score: number; quote: string; reason: string; before: number; after: number; next_review_in_days: number };
export type Result = { type: Kind; feedback: string; scores: Score[];
  answer_key: { top3?: string[]; rationale?: string; underlying_problem?: string; stated_request?: string } };
async function post<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", ...(await authHeaders()) }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) {
    let detail = "";
    try { detail = (await r.json()).detail; } catch { /* not json */ }
    throw new Error(r.status === 503 ? "The tutor model is not configured on the server yet." : detail || `${r.status} ${r.statusText}`);
  }
  return r.json();
}
export const newCase = (kind: Kind) => post<Case>(`/api/learners/${LEARNER}/practice/case?kind=${kind}`);
export const askCustomer = (sid: string, question: string) => post<{ answer: string; questions_left: number }>(`/api/learners/${LEARNER}/practice/${sid}/ask`, { question });
export const submitAnswer = (sid: string, answer: string) => post<Result>(`/api/learners/${LEARNER}/practice/${sid}/submit`, { answer });
