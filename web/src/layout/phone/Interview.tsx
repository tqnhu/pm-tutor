import type { ReactNode } from "react";

export default function InterviewPhone({ goal, plan, mock }: { goal: ReactNode; plan: ReactNode; mock: ReactNode }) {
  return <>{goal}{plan}{mock}</>;
}
