import type { ReactNode } from "react";

type Slots = { brief: ReactNode; summary: ReactNode; list: ReactNode; answer: ReactNode };
/** Prioritization case on a phone: one column. Once three are picked the list folds into the summary row. */
export default function CasePhone({ brief, summary, list, answer }: Slots) {
  return <div className="split">
    <section className="sheet main" aria-labelledby="case-title">{brief}{summary}{list}</section>
    <div className="side">{answer}</div>
  </div>;
}
