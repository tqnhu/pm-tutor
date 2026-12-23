import type { ReactNode } from "react";

export default function TodayDesktop({ header, pick, due }: { header: ReactNode; pick: ReactNode; due: ReactNode }) {
  return <>{header}<div className="today-grid">{pick}{due}</div></>;
}
