import type { ReactNode } from "react";

/** On desktop the mock interview comes before the day-by-day plan. */
export default function InterviewDesktop({ goal, job, plan, mock }: { goal: ReactNode; job: ReactNode; plan: ReactNode; mock: ReactNode }) {
  return <>{job ? <div className="goaljob">{goal}{job}</div> : goal}{mock}{plan}</>;
}
