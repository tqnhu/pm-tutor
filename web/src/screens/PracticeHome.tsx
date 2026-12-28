import { useEffect, useState } from "react";
import { getHistory, getSkills, getToday, PRACTICE_KINDS, type HistoryItem, type PracticeKind, type Skill } from "../api";
import { ago } from "../lib";
import { clockText, suggestedFor } from "../timer";
import { draftSecs, hasDraft } from "./Practice";
import SkillLevel from "../components/SkillLevel";
import { hasSavedPushback } from "./Mock";
import { syncAll, useOnReturn } from "../sync";
import useIsDesktop from "../layout/useIsDesktop";

const BLURB: Record<PracticeKind, string> = {
  prioritization: "Rank requests and defend the order.",
  interview: "Interview a simulated customer.",
  strategy: "Choose where to play and why.",
  prd: "Draft a short spec from a brief.",
  critique: "Find what is wrong in a plan.",
  metrics: "Say how you would know it worked.",
  experiment: "Decide from a table of results.",
  pushback: "Hold your ground under questioning.",
};

/** The Practice tab's first screen: pick a kind of case. Nothing is written by the model until one is picked. */
export default function PracticeHome({ onPick, onLessons }: { onPick: (k: PracticeKind) => void; onLessons: () => void }) {
  const desktop = useIsDesktop();
  const [due, setDue] = useState<Set<string>>(new Set());
  /** A case waiting for you: a clock time for a written case in progress, "In progress" for a conversation. */
  const waiting = (k: PracticeKind): string | null => {
    if (k === "pushback") return hasSavedPushback() ? "In progress" : null;
    if (!hasDraft(k)) return null;
    const s = draftSecs(k);
    return s ? clockText(s) : "In progress";
  };
  const [hist, setHist] = useState<HistoryItem[]>([]);
  /** The latest graded case of a kind: the average score and when. Shown on wide screens only. */
  const last = (k: PracticeKind): string => {
    const h = hist.find((x) => x.type === k && x.scores.length > 0);
    if (!h) return `Not tried yet \u00b7 about ${suggestedFor(k)} min`;
    const avg = Math.round((h.scores.reduce((t, s) => t + s.score, 0) / h.scores.length) * 10) / 10;
    return `Last: ${avg} of 5 \u00b7 ${ago(h.at).replace("Last practised ", "")}`;
  };
  const [skills, setSkills] = useState<Skill[]>([]);
  const [, setSynced] = useState(0); // bumped to redraw once work from other devices is in
  const load = () => {
    getToday().then((t) => setDue(new Set(t.due.map((s) => s.kind)))).catch(() => {});
    getHistory().then(setHist).catch(() => {});
    getSkills().then(setSkills).catch(() => {});
    syncAll().then(() => setSynced((n) => n + 1), () => {});
  };
  useEffect(load, []);
  useOnReturn(load);
  return <>
    <div><h1>Practice</h1><p className="aside">Pick a kind of case. The tutor writes a fresh one each time and grades it against a rubric.</p></div>
    <ul className="kinds" aria-label="Case types">
      {PRACTICE_KINDS.map(({ id, label }) => <li key={id}>
        <button className="kind" onClick={() => onPick(id)}>
          <span><b className="serif">{label}{due.has(id) && <span className="kdot due"><i aria-hidden="true" />Due<span className="sr"> for review</span></span>}{waiting(id) && <span className="kdot go"><i aria-hidden="true" />{waiting(id)}<span className="sr"> case in progress</span></span>}</b><span className="blurb">{BLURB[id]}</span><span className="lvls">{skills.filter((s) => s.kind === id).map((s) => <SkillLevel key={s.id} s={s} />)}</span><span className="klast">{last(id)}</span></span>
          <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </li>)}
    </ul>
    {/* On desktop, Lessons has its own place in the sidebar. */}
    {!desktop && <div className="morerow"><button type="button" className="kind" onClick={onLessons}>
      <span><b className="serif">Lessons and glossary</b><span className="blurb">The method behind each skill.</span></span>
      <svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button></div>}
  </>;
}
