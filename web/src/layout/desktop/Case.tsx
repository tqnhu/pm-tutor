import type { ReactNode } from "react";

type Slots = { brief: ReactNode; list: ReactNode; topThree: ReactNode; answer: ReactNode };
/** Prioritization case on desktop: the case on the left, the picks and the answer on the right. */
export default function CaseDesktop({ brief, list, topThree, answer }: Slots) {
  return <div className="split">
    <section className="sheet main" aria-labelledby="case-title">{brief}{list}</section>
    <div className="side">{topThree}{answer}</div>
  </div>;
}
