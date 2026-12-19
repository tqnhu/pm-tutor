export type Skill = { id: string; name: string; group: string; mastery: number; due: boolean; interview_only: boolean };
export type Today = { pick: Skill; due: Skill[]; has_goal: boolean };
export const LEARNER = "me";
async function get<T>(path: string): Promise<T> {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
  return r.json();
}
export const getSkills = () => get<{ skills: Skill[] }>(`/api/learners/${LEARNER}/skills`).then((d) => d.skills);
export const getToday = () => get<Today>(`/api/learners/${LEARNER}/today`);
export async function chat(text: string): Promise<string> {
  const r = await fetch(`/api/learners/${LEARNER}/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
  if (!r.ok) throw new Error(r.status === 503 ? "The tutor model is not configured on the server yet." : `${r.status}`);
  return (await r.json()).reply;
}
