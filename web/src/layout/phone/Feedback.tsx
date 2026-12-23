import type { ReactNode } from "react";

type Slots = { top: ReactNode; hero: ReactNode; summary: ReactNode; answers: ReactNode; extra?: ReactNode; footer: ReactNode };
/** Case, pushback and mock feedback on a phone: one column, scores as foldable rows near the top. */
export default function FeedbackPhone({ top, hero, summary, answers, extra, footer }: Slots) {
  return <>{top}<div className="split mockfb">{hero}{summary}{answers}{extra}{footer}</div></>;
}
