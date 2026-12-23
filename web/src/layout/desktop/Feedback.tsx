import type { ReactNode } from "react";

type Slots = { top: ReactNode; hero: ReactNode; answers: ReactNode; extra?: ReactNode; cards: ReactNode; footer: ReactNode };
/** Feedback on desktop: your words on the left, a card per score on the right. */
export default function FeedbackDesktop({ top, hero, answers, extra, cards, footer }: Slots) {
  return <>{top}<div className="split mockfb">
    <div className="main">{hero}{answers}{extra}</div>
    <div className="side" style={{ gap: 18 }}>{cards}{footer}</div>
  </div></>;
}
