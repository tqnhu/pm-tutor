import type { ReactNode } from "react";

type Slots = { brief: ReactNode; tips?: ReactNode; topThree: ReactNode; answer: ReactNode };
/** Prioritization case on desktop: the case across the top, then the picks beside the answer. */
export default function CaseDesktop({ brief, tips, topThree, answer }: Slots) {
  return <div className="stack" style={{ gap: 24 }}>
    <section aria-labelledby="case-title">{brief}</section>
    {tips}
    <div className="split">
      <div className="side">{topThree}</div>
      <div className="main">{answer}</div>
    </div>
  </div>;
}
