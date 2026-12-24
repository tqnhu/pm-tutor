import type { ReactNode } from "react";

type Slots = { header: ReactNode; pick: ReactNode; due: ReactNode; goal: ReactNode; week: ReactNode; tutor: ReactNode; session: ReactNode };
export default function TodayDesktop({ header, pick, due, goal, week, tutor, session }: Slots) {
  return <>{header}<div className="today-grid"><div className="stack col">{session}{pick}{tutor}{due}</div><div className="stack col">{goal}{week}</div></div></>;
}
