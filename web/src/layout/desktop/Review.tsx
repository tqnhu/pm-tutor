import { type ReactNode } from "react";

type Slots = { onBack: () => void; title: ReactNode; tabs: ReactNode; nav: ReactNode; summary: ReactNode; calendar: ReactNode; moved: ReactNode; side: ReactNode };
/** No back link: "Today" in the sidebar leads back. */
export default function ReviewDesktop({ title, tabs, nav, summary, calendar, moved, side }: Slots) {
  return <><div className="rvtop">{title}{tabs}{nav}</div><div className="today-grid"><div className="stack col">{calendar}{moved}</div><div className="stack col">{summary}{side}</div></div></>;
}
