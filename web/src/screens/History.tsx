import { useEffect, useState } from "react";
import { Attempt, Case, getHistory, HistoryItem, Kind, retakeCase } from "../api";
import { Label } from "../components/ui";
import { plateaued } from "../lib";
import { hasDraft, seedRetake } from "./Practice";
import { syncAll, useOnReturn } from "../sync";

const TYPE: Record<string, string> = { prioritization: "Prioritization", interview: "Customer discovery", mock_interview: "Mock interview", strategy: "Strategy", prd: "Write a PRD", critique: "Spot the flaw", pushback: "Stakeholder pushback" };
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const avgOf = (h: HistoryItem) => (h.scores.length ? h.scores.reduce((a, s) => a + s.score, 0) / h.scores.length : 0);
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `\u2212${-n}` : "same");
const WEEK = 7 * 86400000;
type Filter = "all" | "practice" | "mock";
const isMock = (h: HistoryItem) => h.type === "mock_interview";
/** Sessions in a window, with their mean score. Retakes count as sessions too. */
const windowStats = (xs: HistoryItem[], from: number, to: number, now: number) => {
  const inside = xs.filter((h) => h.at && now - new Date(h.at).getTime() >= from && now - new Date(h.at).getTime() < to);
  const scored = inside.filter((h) => h.scores.length);
  return { n: inside.length, avg: scored.length ? scored.reduce((a, h) => a + avgOf(h), 0) / scored.length : null };
};
const BARS_FROM = 5; // from this many attempts a row shows a bar per attempt instead of a chip per attempt

/** One bar per attempt: the first in green, the latest three dark, the rest grey (their detail is no longer kept). */
function Bars({ attempts }: { attempts: Attempt[] }) {
  return <div className="bars" role="img" aria-label={`Average score of each of ${attempts.length} attempts: ${attempts.map((a) => a.avg.toFixed(1)).join(", ")}`}>
    {attempts.map((a, i) => <i key={a.no} className={i === 0 ? "k" : i >= attempts.length - 3 ? "l" : ""} style={{ height: `${Math.round((a.avg / 5) * 34)}px` }} />)}
  </div>;
}

/** One dot per attempt for each skill; higher means a better score. */
function Trend({ attempts, names }: { attempts: Attempt[]; names: Record<string, string> }) {
  const skills = Object.keys(attempts[attempts.length - 1].scores);
  return <div><Label>Trend by skill</Label>
    <div className="trend">
      {skills.map((sk) => {
        const v = attempts.map((a) => a.scores[sk]).filter((x) => x !== undefined);
        return <div key={sk} style={{ display: "contents" }}>
          <span className="serif" style={{ fontSize: 17 }}>{names[sk] ?? sk}</span>
          <span className="dots" role="img" aria-label={`${names[sk] ?? sk}: ${v.join(", ")}`}>
            {v.map((s, i) => <i key={i} className={i === 0 ? "k" : i >= v.length - 3 ? "l" : ""} style={{ opacity: 0.35 + 0.13 * s, transform: `translateY(${(3 - s) * 2}px)` }} />)}
          </span>
          <b className={v[v.length - 1] > v[0] ? "up" : "same"}>{signed(v[v.length - 1] - v[0])}</b>
        </div>;
      })}
    </div>
    <div className="kept"><span className="a">Attempt 1 (full detail kept)</span><span className="b">Attempts in between (scores only)</span><span className="c">Latest 3 (full detail kept)</span></div>
  </div>;
}

function CaseRow({ h, open, onToggle, onRetake, onNew, busy, confirm, err }: {
  h: HistoryItem; open: boolean; onToggle: () => void; onRetake: () => void; onNew: () => void; busy: boolean; confirm: boolean; err: string;
}) {
  const attempts = h.attempts ?? [], many = attempts.length > 1, bars = attempts.length >= BARS_FROM;
  const full = h.full ?? [];
  const [sel, setSel] = useState<number>(h.attempt_no ?? 1);
  const shown: HistoryItem & { no: number } = full.find((f) => f.no === sel) ?? { ...h, no: h.attempt_no ?? 1 };
  const first = attempts[0];
  const names = Object.fromEntries(h.scores.map((s) => [s.skill, s.name]));
  const plateau = plateaued(attempts.map((a) => a.avg)), atCap = !!h.max_attempts && attempts.length >= h.max_attempts;
  const compacted = attempts.some((a) => !a.detail);
  const delta = first && many ? Math.round((attempts[attempts.length - 1].avg - first.avg) * 10) / 10 : 0;
  return <li className="plate" style={{ padding: "18px 22px" }}>
    <button className="histrow" aria-expanded={open} onClick={onToggle}>
      <span className="stack" style={{ gap: 6, textAlign: "left" }}>
        <Label>{when(h.at)} &middot; {TYPE[h.type] ?? h.type}</Label><span className="serif" style={{ fontSize: 20 }}>{h.title}</span>
        {h.scores.length > 0 && <span className="chips2" aria-label="Scores">{h.scores.map((s) => <span key={s.skill} className="att sc">{s.name} <b>{s.score}</b><i> / 5</i></span>)}</span>}
        {many && !bars && <span className="chips2">{attempts.map((a) => <span key={a.no} className="att">Attempt {a.no} &middot; {a.avg.toFixed(1)}</span>)}<span className={`dl2 ${delta > 0 ? "up" : "same"}`}>{signed(delta)}</span></span>}
        {many && bars && <span className="chips2"><span className="att">Attempt {attempts.length}</span><span className="aside" style={{ margin: 0, fontSize: 14 }}>First {first.avg.toFixed(1)} &rarr; Latest {attempts[attempts.length - 1].avg.toFixed(1)}</span><span className={`dl2 ${delta > 0 ? "up" : "same"}`}>{signed(delta)}</span></span>}
      </span>
      <svg className="chev" width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
    {bars && <div className="barsrow"><Bars attempts={attempts} /><span className="aside" style={{ margin: 0, fontSize: 13 }}>{attempts.length} attempts</span></div>}
    {open && <div className="stack" style={{ gap: 14, marginTop: 14 }}>
      {many && <div className="chips2" role="group" aria-label="Attempts with full detail">
        {full.map((f) => <button key={f.no} type="button" className="att" aria-pressed={f.no === shown.no} onClick={() => setSel(f.no)}>Attempt {f.no} &middot; {avgOf(f).toFixed(1)}</button>)}
      </div>}
      {bars && <Trend attempts={attempts} names={names} />}
      {many && shown.no > 1 && <div className="cmp" role="table" aria-label="First try against this try">
        <span className="hd">Skill</span><span className="hd">Try 1</span><span className="hd">Try {shown.no}</span><span className="hd">Change</span>
        {shown.scores.map((s) => { const a = first.scores[s.skill], d = s.score - (a ?? s.score); return <div key={s.skill} style={{ display: "contents" }}>
          <span className="serif" style={{ fontSize: 17 }}>{s.name}</span><b>{a ?? "\u2013"}</b><b className={d > 0 ? "up" : ""}>{s.score}</b><b className={d > 0 ? "up" : "same"}>{signed(d)}</b></div>; })}
      </div>}
      {many && <p className="note3" role="note"><b>Retakes do not change your mastery or review dates.</b> They are for practice and comparison. Only new cases count.
        {plateau && <> You have retaken this case {attempts.length - 1} times and your last three scores are close, so a new case will show more than another retake.</>}</p>}
      <p className="lead" style={{ whiteSpace: "pre-wrap", fontSize: 16 }}>{shown.feedback}</p>
      {!!shown.coach_asks && <p className="aside" style={{ margin: 0, fontSize: 14 }}>You asked the coach {shown.coach_asks} time{shown.coach_asks === 1 ? "" : "s"} on this one.</p>}
      {shown.scores.map((s) => <div key={s.skill} className="row"><div style={{ display: "flex", justifyContent: "space-between" }}><span className="serif" style={{ fontSize: 17 }}>{s.name}</span><b className="serif">{s.score} of 5</b></div>
        <span style={{ fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</span><q className="quote">{s.quote}</q></div>)}
      {compacted && <p className="aside" style={{ margin: 0, fontSize: 14 }}>Feedback and quotes are kept for your first attempt and your latest {full.length - 1}. Attempts in between keep their scores only.</p>}
      {confirm && <p className="note3" role="alert">You have a {TYPE[h.type] ?? "case"} in progress in Practice. A retake replaces it. Press Retake again to continue.</p>}
      {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
      {atCap && <p className="aside" style={{ margin: 0, fontSize: 14 }}>You have retaken this case {h.max_attempts! - 1} times. Try a new case to keep learning.</p>}
      {(h.can_retake || atCap || plateau) && <div className="actions">
        {(plateau || atCap) && <button className="btn inline" onClick={onNew}>Try a new case</button>}
        {h.can_retake && <button className={plateau || atCap ? "retake" : "btn2"} disabled={busy} onClick={onRetake}>{busy ? "Preparing…" : many ? "Retake again" : "Retake this case"}</button>}
      </div>}
    </div>}
  </li>;
}

export default function History({ onRetake, onNew }: { onRetake?: (c: Case) => void; onNew?: (kind: Kind) => void } = {}) {
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [open, setOpen] = useState<string>("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [confirm, setConfirm] = useState("");
  const [rerr, setRerr] = useState<{ id: string; msg: string } | null>(null);
  useEffect(() => { getHistory().then(setItems).catch((e) => setErr(String(e.message))); }, []);
  useOnReturn(() => { getHistory().then(setItems, () => {}); });
  if (err) return <p className="err">Could not load history: {err}</p>;
  if (!items) return <p className="aside">Loading…</p>;
  const retake = async (h: HistoryItem) => {
    await syncAll().catch(() => {}); // a case in progress on another device counts too
    if (hasDraft(h.type) && confirm !== h.id) { setConfirm(h.id); return; }
    setBusy(h.id); setConfirm(""); setRerr(null);
    try { const c = await retakeCase(h.id); seedRetake(c); onRetake?.(c); } catch (e) { setRerr({ id: h.id, msg: (e as Error).message }); } finally { setBusy(""); }
  };
  const now = Date.now();
  const thisW = windowStats(items, 0, WEEK, now), lastW = windowStats(items, WEEK, 2 * WEEK, now);
  const change = thisW.avg !== null && lastW.avg !== null ? Math.round((thisW.avg - lastW.avg) * 10) / 10 : null;
  const shown = items.filter((h) => (filter === "all" ? true : filter === "mock" ? isMock(h) : !isMock(h)));
  const recent = shown.filter((h) => h.at && now - new Date(h.at).getTime() < WEEK), earlier = shown.filter((h) => !recent.includes(h));
  const list = (xs: HistoryItem[]) => <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 14 }}>
    {xs.map((h) => <CaseRow key={h.id} h={h} open={open === h.id} onToggle={() => setOpen(open === h.id ? "" : h.id)}
      onRetake={() => void retake(h)} onNew={() => onNew?.(h.type as Kind)} busy={busy === h.id} confirm={confirm === h.id} err={rerr?.id === h.id ? rerr.msg : ""} />)}
  </ul>;
  return <>
    <div><h1>History</h1><p className="aside">Every graded case and interview, newest first. Open one to see its scores and the words they came from.</p></div>
    {items.length === 0 && <section className="sheet"><h2>Nothing here yet</h2><p className="aside">Finish a practice case or a mock interview and it will show up here.</p></section>}
    {items.length > 0 && <>
      <div className="hstats" role="group" aria-label="This week">
        <div><b className="serif">{thisW.n}</b><span>session{thisW.n === 1 ? "" : "s"} this week</span></div>
        <div><b className="serif">{thisW.avg !== null ? thisW.avg.toFixed(1) : "\u2013"}</b><span>average score, of 5</span></div>
        <div><b className="serif">{change === null ? "\u2013" : change > 0 ? `+${change}` : change < 0 ? `\u2212${-change}` : "0"}</b><span>since last week</span></div>
      </div>
      <div className="seg" role="group" aria-label="Show">
        {([["all", "All"], ["practice", "Practice"], ["mock", "Mock"]] as const).map(([k, l]) => <button type="button" key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      {shown.length === 0 && <p className="aside">No {filter === "mock" ? "mock interviews" : "practice cases"} yet.</p>}
      <div className="stack hlist" style={{ gap: 14 }}>
        {recent.length > 0 && <><Label>This week</Label>{list(recent)}</>}
        {earlier.length > 0 && <><Label>Earlier</Label>{list(earlier)}</>}
      </div>
    </>}
  </>;
}
