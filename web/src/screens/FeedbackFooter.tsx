import { Label } from "../components/ui";
import useIsDesktop from "../layout/useIsDesktop";

/** Case feedback, pushback feedback and mock feedback end the same way. The wording lives here only, so the three cannot drift apart. */
const UNIT = {
  case: { again: "Another case", back: "Back to practice", weakest: "this case" },
  mock: { again: "Another mock", back: "Back to interview", weakest: "this round" },
} as const;

export default function FeedbackFooter({ unit, weakest, onAgain, onBack }: { unit: keyof typeof UNIT; weakest?: string; onAgain: () => void; onBack?: () => void }) {
  const u = UNIT[unit];
  const desktop = useIsDesktop();
  // On desktop the sidebar leads back to Practice and the Coach button is always there, so neither is repeated.
  return <>
    <section className="sheet stack nextstep" aria-label="Next step"><Label>Next step</Label>
      {weakest && <div className="serif" style={{ fontSize: 20 }}>{weakest} is your weakest skill in {u.weakest}.</div>}</section>
    {onBack && !(desktop && unit === "case") && <button type="button" className="backrow" onClick={onBack}>{u.back}</button>}
    <section className="submitbar stack nextbar" aria-label="Actions"><div className="actions subrow">
      {!desktop && <button className="btn2" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>}
      <button className="btn inline" onClick={onAgain}>{u.again}</button></div></section>
  </>;
}
