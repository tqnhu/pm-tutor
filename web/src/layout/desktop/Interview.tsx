import type { ReactNode } from "react";

/** On desktop the mock interview comes before the day-by-day plan. */
export default function InterviewDesktop({ goal, plan, mock }: { goal: ReactNode; plan: ReactNode; mock: ReactNode }) {
  return <>{goal}{mock}{plan}</>;
}
