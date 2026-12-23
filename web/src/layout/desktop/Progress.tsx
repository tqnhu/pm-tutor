import type { ReactNode } from "react";

type Slots = { header: ReactNode; strongest: ReactNode; pick: ReactNode; groups: ReactNode; gains: ReactNode };
export default function ProgressDesktop({ header, strongest, pick, groups, gains }: Slots) {
  return <>{header}<div className="split progress-top"><div className="stats">{strongest}</div>{pick}</div>{groups}{gains}</>;
}
