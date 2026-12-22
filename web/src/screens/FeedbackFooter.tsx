import { Label } from "../components/ui";

/** Case feedback, pushback feedback and mock feedback end the same way. The wording lives here only, so the three cannot drift apart. */
const UNIT = {
  case: { again: "Another case", weakest: "this case" },
  mock: { again: "Another mock", weakest: "this round" },
} as const;

export default function FeedbackFooter({ unit, weakest, onAgain, onBack }: { unit: keyof typeof UNIT; weakest?: string; onAgain: () => void; onBack?: () => void }) {
  const u = UNIT[unit];
  return <>
    <section className="sheet stack nextstep" aria-label="Next step"><Label>Next step</Label>
      {weakest && <div className="serif" style={{ fontSize: 20 }}>{weakest} is your weakest skill in {u.weakest}.</div>}</section>
    {onBack && <button type="button" className="backrow" onClick={onBack}>Back to practice</button>}
    <section className="submitbar stack nextbar" aria-label="Actions"><div className="actions subrow">
      <button className="btn2" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>
      <button className="btn inline" onClick={onAgain}>{u.again}</button></div></section>
  </>;
}
