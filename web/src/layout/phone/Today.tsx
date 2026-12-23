import type { ReactNode } from "react";

type Slots = { header: ReactNode; pick: ReactNode; due: ReactNode; goal: ReactNode; week: ReactNode };
export default function TodayPhone({ header, pick, due, goal, week }: Slots) {
  return <>{header}{pick}{goal}{week}{due}</>;
}
