import type { ReactNode } from "react";

type Slots = { header: ReactNode; pick: ReactNode; groups: ReactNode; gains: ReactNode };
/** Phones show today's pick first and no summary tile. */
export default function ProgressPhone({ header, pick, groups, gains }: Slots) {
  return <>{header}{pick}{groups}{gains}</>;
}
