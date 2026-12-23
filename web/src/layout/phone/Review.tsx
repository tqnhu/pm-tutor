import { type ReactNode } from "react";

type Slots = { onBack: () => void; title: ReactNode; tabs: ReactNode; nav: ReactNode; summary: ReactNode; calendar: ReactNode; moved: ReactNode; side: ReactNode };
export default function ReviewPhone({ onBack, title, tabs, nav, summary, calendar, moved, side }: Slots) {
  return <><button className="link back" onClick={onBack}>&larr; Today</button>{title}{tabs}{nav}{summary}{calendar}{moved}{side}</>;
}
