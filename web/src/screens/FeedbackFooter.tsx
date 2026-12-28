import type { ReactNode } from "react";
import { Label } from "../components/ui";
import useIsDesktop from "../layout/useIsDesktop";
import LessonLink from "../lessons/LessonLink";
import { WEAK_SCORE } from "../lessons";

/** Case feedback, pushback feedback and mock feedback end the same way. The wording lives here only, so the three cannot drift apart. */
const UNIT = {
  case: { again: "Another case", back: "Back to practice", weakest: "this case" },
  mock: { again: "Another mock", back: "Back to interview", weakest: "this round" },
} as const;

export default function FeedbackFooter({ unit, weakest, onAgain, onBack, report }: { unit: keyof typeof UNIT; weakest?: { skill: string; name: string; score: number }; onAgain: () => void; onBack?: () => void; report?: ReactNode }) {
  const u = UNIT[unit];
  const desktop = useIsDesktop();
  // On desktop the sidebar, or the link at the top of mock feedback, leads back, and the Coach button is always there.
  return <>
    <section className="sheet stack nextstep" aria-label="Next step"><Label>Next step</Label>
      {weakest && <div className="serif" style={{ fontSize: 20 }}>{weakest.name} is your weakest skill in {u.weakest}.</div>}
      {weakest && weakest.score <= WEAK_SCORE && <LessonLink skill={weakest.skill} prefix="Read the lesson" />}</section>
    {onBack && !desktop && <button type="button" className="backrow" onClick={onBack}>{u.back}</button>}
    <section className="submitbar stack nextbar" aria-label="Actions"><div className="actions subrow">
      {!desktop && <button className="btn2" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>}
      <button className="btn inline" onClick={onAgain}>{u.again}</button></div></section>
    {report}
  </>;
}
