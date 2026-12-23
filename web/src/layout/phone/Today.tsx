import type { ReactNode } from "react";

export default function TodayPhone({ header, pick, due }: { header: ReactNode; pick: ReactNode; due: ReactNode }) {
  return <>{header}{pick}{due}</>;
}
