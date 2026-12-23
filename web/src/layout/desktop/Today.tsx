import type { ReactNode } from "react";

type Slots = { header: ReactNode; pick: ReactNode; due: ReactNode; goal: ReactNode; week: ReactNode };
export default function TodayDesktop({ header, pick, due, goal, week }: Slots) {
  return <>{header}<div className="today-grid"><div className="stack col">{pick}{due}</div><div className="stack col">{goal}{week}</div></div></>;
}
