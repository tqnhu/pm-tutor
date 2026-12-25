import type { ReactNode } from "react";

export default function InterviewPhone({ goal, job, plan, mock }: { goal: ReactNode; job: ReactNode; plan: ReactNode; mock: ReactNode }) {
  return <>{goal}{job}{plan}{mock}</>;
}
