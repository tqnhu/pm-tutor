import type { ReactNode } from "react";

type Slots = { header: ReactNode; pick: ReactNode; due: ReactNode; goal: ReactNode; week: ReactNode; tutor: ReactNode; session: ReactNode };
export default function TodayPhone({ header, pick, due, goal, week, tutor, session }: Slots) {
  return <>{header}{session}{pick}{tutor}{goal}{week}{due}</>;
}
