import { useEffect, useState } from "react";
import { getHistory, HistoryItem } from "../api";
import { Label, Pill } from "../components/ui";

const TYPE: Record<string, string> = { prioritization: "Prioritization", interview: "Customer discovery", mock_interview: "Mock interview", strategy: "Strategy", prd: "Write a PRD", critique: "Spot the flaw", pushback: "Stakeholder pushback" };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

export default function History() {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [open, setOpen] = useState<string>("");
  const [err, setErr] = useState("");
  useEffect(() => { getHistory().then(setItems).catch((e) => setErr(String(e.message))); }, []);
  if (err) return <p className="err">Could not load history: {err}</p>;
  if (!items) return <p className="aside">Loading…</p>;
  return <>
    <div><h1>History</h1><p className="aside">Every graded case and interview, newest first. Open one to see its scores and the words they came from.</p></div>
    {items.length === 0 && <section className="sheet"><h2>Nothing here yet</h2><p className="aside">Finish a practice case or a mock interview and it will show up here.</p></section>}
    <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 14, maxWidth: 820 }}>
      {items.map((h) => {
        const isOpen = open === h.id, avg = h.scores.length ? h.scores.reduce((a, s) => a + s.score, 0) / h.scores.length : 0;
        return <li key={h.id} className="plate" style={{ padding: "18px 22px" }}>
          <button className="histrow" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? "" : h.id)}>
            <span className="stack" style={{ gap: 4, textAlign: "left" }}><Label>{when(h.at)} &middot; {TYPE[h.type] ?? h.type}</Label><span className="serif" style={{ fontSize: 20 }}>{h.title}</span></span>
            <Pill>{avg.toFixed(1)} of 5</Pill>
          </button>
          {isOpen && <div className="stack" style={{ gap: 14, marginTop: 14 }}>
            <p className="lead" style={{ whiteSpace: "pre-wrap", fontSize: 16 }}>{h.feedback}</p>
            {!!h.coach_asks && <p className="aside" style={{ margin: 0, fontSize: 14 }}>You asked the coach {h.coach_asks} time{h.coach_asks === 1 ? "" : "s"} on this one.</p>}
            {h.scores.map((s) => <div key={s.skill} className="row"><div style={{ display: "flex", justifyContent: "space-between" }}><span className="serif" style={{ fontSize: 17 }}>{s.name}</span><b className="serif">{s.score} of 5</b></div>
              <span style={{ fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</span><q className="quote">{s.quote}</q></div>)}
          </div>}
        </li>;
      })}
    </ul>
  </>;
}
