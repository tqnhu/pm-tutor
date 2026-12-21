import { useEffect, useState } from "react";
import { getToday, PRACTICE_KINDS, type PracticeKind } from "../api";

const BLURB: Record<PracticeKind, string> = {
  prioritization: "Rank requests and defend the order.",
  interview: "Interview a simulated customer.",
  strategy: "Choose where to play and why.",
  prd: "Draft a short spec from a brief.",
  critique: "Find what is wrong in a plan.",
  pushback: "Hold your ground under questioning.",
};

/** The Practice tab's first screen: pick a kind of case. Nothing is written by the model until one is picked. */
export default function PracticeHome({ onPick }: { onPick: (k: PracticeKind) => void }) {
  const [due, setDue] = useState<Set<string>>(new Set());
  useEffect(() => { getToday().then((t) => setDue(new Set(t.due.map((s) => s.kind)))).catch(() => {}); }, []);
  return <>
    <div><h1>Practice</h1><p className="aside">Pick a kind of case. The tutor writes a fresh one each time and grades it against a rubric.</p></div>
    <ul className="kinds" aria-label="Case types">
      {PRACTICE_KINDS.map(({ id, label }) => <li key={id}>
        <button className="kind" onClick={() => onPick(id)}>
          <span><b className="serif">{label}</b><span className="blurb">{BLURB[id]}</span>{due.has(id) && <span className="dueflag">Review due</span>}</span>
          <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </li>)}
    </ul>
  </>;
}
