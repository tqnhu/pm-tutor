import type { Skill } from "../api";

const iso = (d: number) => new Date(Date.now() + d * 86400000).toISOString();
export const sk = (id: string, name: string, group: string, mastery: number, o: Partial<Skill> = {}): Skill =>
  ({ id, name, group, mastery, due: false, interview_only: false, kind: ({ prio: "prioritization", disc: "interview", int: "mock", str: "strategy", prd: "prd", crit: "critique", stk: "pushback", met: "metrics", exp: "experiment" } as const)[id.split(".")[0] as "prio"], evidence: 2, last_practiced: iso(-2), next_review: iso(5), ...o });

export const skills: Skill[] = [
  sk("prio.tradeoffs", "Trade-offs", "Prioritization", 65, { next_review: iso(9) }),
  sk("prio.evidence_weighting", "Evidence weighting", "Prioritization", 40, { due: true, last_practiced: iso(-7), next_review: iso(-1) }),
  sk("prio.effort_estimation", "Effort and risk", "Prioritization", 15, { due: true }),
  sk("disc.open_questions", "Open questions", "Customer discovery", 45),
  sk("int.story_structure", "Answer structure", "Interview preparation", 53, { interview_only: true }),
  sk("int.specifics", "Concrete specifics", "Interview preparation", 28, { interview_only: true }),
];
export const progress = { skills, mocks: {} as Record<string, number>, sessions_week: 4, sessions_30d: 9, due: skills.filter((s) => s.due), strongest: skills[0] };

export const mockScores = [
  { skill: "int.story_structure", name: "Answer structure", score: 4, quote: "so I cut it and offered a lighter CSV export instead", reason: "A clear decision.", before: 30, after: 53, next_review_in_days: 8 },
  { skill: "int.specifics", name: "Concrete specifics", score: 2, quote: "the usage data and the cost of two engineers", reason: "Data without a result.", before: 30, after: 28, next_review_in_days: 5 },
];
export const answers = [
  "At my last company we had a request for a custom module. Only three of forty accounts used it, so I cut it and offered a lighter CSV export instead.",
  "The sales lead did. I showed him the usage data and the cost of two engineers and asked which deals it would unblock.",
  "Churn did not move.", "Yes, I would.", "I would document it.",
];
export const questions = ["Tell me about a feature you decided not to build.", "Who pushed back?", "What happened to churn?", "Would you do it again?", "What would you change?"];
