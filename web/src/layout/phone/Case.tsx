import type { ReactNode } from "react";

type Slots = { brief: ReactNode; tips?: ReactNode; answer: ReactNode };
/** Prioritization case on a phone: one column. Once three are picked the list folds into the summary row. */
export default function CasePhone({ brief, tips, answer }: Slots) {
  return <div className="split">
    <section className="main" aria-labelledby="case-title">{brief}{tips}</section>
    <div className="side">{answer}</div>
  </div>;
}
