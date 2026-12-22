import { useEffect, useRef, useState } from "react";
import { Case, Kind, LEARNER, newCase, Result, submitAnswer } from "../api";
import { Bar, Doodle, Label, TaskCard, Title } from "../components/ui";
import Timer from "../components/Timer";
import { suggestedFor, useClock } from "../timer";
import Discovery from "./Discovery";
import Feedback from "./Feedback";
import Written, { KIND_NAME, prdAnswer } from "./Written";
import { useCoach } from "../coach/Coach";

let slot = ""; // each case type keeps its own draft and clock
const key = () => `pm-tutor.practice.${LEARNER}${slot}`; // per learner, so a shared device keeps drafts apart
export type Saved = { case: Case; picks: string[]; why: string; parts?: string[]; startedAt: number; elapsed?: number; paused?: boolean; auto?: boolean; chat: { q: string; a: string }[]; left: number; summarising: boolean };
const keyFor = (type: string) => `pm-tutor.practice.${LEARNER}${type === "prioritization" ? "" : `.${type}`}`;
/** Says what is still missing before Submit works. */
function submitHint(picked: number, why: string): string {
  const need = 3 - picked, short = why.trim().length < 20;
  if (need > 0 && short) return `Pick ${need} more item${need === 1 ? "" : "s"} and write a sentence to submit.`;
  if (need > 0) return `Pick ${need} more item${need === 1 ? "" : "s"} to submit.`;
  return "Write a sentence or two to submit.";
}

/** Seconds on the clock of a case in progress, or null when none is saved. */
export const draftSecs = (type: string): number | null => {
  try { const s = JSON.parse(localStorage.getItem(keyFor(type)) || "null") as Saved | null; return s ? Math.max(0, Math.round(s.elapsed ?? 0)) : null; } catch { return null; }
};
/** Whether a case of this type is already in progress, so a retake does not silently replace it. */
export const hasDraft = (type: string): boolean => { try { return localStorage.getItem(keyFor(type)) !== null; } catch { return false; } };
/** Put a retake in the place Practice reads its case from. */
export const seedRetake = (c: Case) => {
  const s: Saved = { case: c, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false };
  try { localStorage.setItem(keyFor(c.type), JSON.stringify(s)); } catch { /* storage unavailable */ }
};
const load = (): Saved | null => { try { return JSON.parse(localStorage.getItem(key()) || "null"); } catch { return null; } };
const save = (s: Saved | null) => { try { s ? localStorage.setItem(key(), JSON.stringify(s)) : localStorage.removeItem(key()); } catch { /* storage unavailable */ } };
const PRD_BLANK = ["", "", "", ""];
const LOCK = "The coach opens again after your score, so the exercise stays fair.";
const draftOf = (s: Saved): string => {
  const t = s.case.type, items = s.case.public.items ?? [];
  if (t === "prioritization") return `${s.picks.map((p, i) => `${i + 1}. ${items.find((x) => x.id === p)?.name ?? p}`).join("\n")}\n${s.why}`.trim();
  return t === "prd" ? prdAnswer(s.parts ?? []) : t === "interview" ? "" : s.why;
};

export default function Practice({ goProgress, kind }: { goProgress: () => void; kind: Kind }) {
  slot = kind === "prioritization" ? "" : `.${kind}`;
  const [state, setState] = useState<Saved | null>(load);
  const [busy, setBusy] = useState<"" | "case" | "submit">("");
  const [err, setErr] = useState("");
  const [peek, setPeek] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const seenKey = `pm-tutor.seen.${LEARNER}${slot}`;
  const timer = useClock(state, (c) => update({ startedAt: c.startedAt, elapsed: c.elapsed, paused: c.paused, auto: c.auto }), !result, LEARNER, seenKey);
  const started = useRef(false);
  useCoach(state ? { sid: state.case.scenario_id, phase: result ? "feedback" : "case", label: state.case.public.title ?? KIND_NAME[state.case.type],
    draft: draftOf(state), locked: !result && state.case.type === "interview" ? LOCK : null } : null);

  const begin = async () => {
    setBusy("case"); setErr(""); setResult(null);
    try {
      const c = await newCase(kind);
      const s: Saved = { case: c, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false };
      save(s); setState(s);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  useEffect(() => { if (!state && !started.current) { started.current = true; void begin(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (patch: Partial<Saved>) => setState((s) => { if (!s) return s; const n = { ...s, ...patch }; save(n); return n; });

  if (result && state) return <Feedback result={result} items={state.case.public.items ?? []} time={timer.off ? null : { secs: timer.secs, suggestedMin: suggestedFor(state.case.type), stopped: timer.stopped }} onNext={() => { save(null); setState(null); setResult(null); started.current = true; void begin(); }} onDone={() => { save(null); setState(null); setResult(null); goProgress(); }} />;
  if (busy === "case" || (!state && !err)) return <><Title title="Writing your case" sub="Checking it reads fairly before you see it. About 20 seconds." /><div className="sheet" aria-busy="true"><Bar pct={35} /></div></>;
  if (!state) return <><Title title="Practice" /><p className="err" role="alert">{err}</p><button className="btn" onClick={begin}>Try again</button></>;

  const { picks, why } = state;
  const items = state.case.public.items ?? [];
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const toggle = (id: string) => update({ picks: picks.includes(id) ? picks.filter((p) => p !== id) : picks.length < 3 ? [...picks, id] : picks });
  const ready = picks.length === 3 && why.trim().length >= 20;
  const send = async (answer: string) => {
    setBusy("submit"); setErr("");
    try { setResult(await submitAnswer(state.case.scenario_id, answer)); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const submit = () => send(`My top three, in order:\n${picks.map((p, i) => `${i + 1}. ${name(p)}`).join("\n")}\n\nWhy: ${why.trim()}`);

  const timerRow = <>
    {state.case.retake && <p className="note3" role="note"><b>Retake, attempt {state.case.retake.attempt_no}.</b> It will not change your mastery or review dates. The answer key stays hidden until you submit.</p>}
    <Timer label={`${KIND_NAME[state.case.type]} · ${state.case.difficulty}`} secs={timer.secs} suggestedMin={suggestedFor(state.case.type)}
      paused={timer.paused} auto={timer.auto} stopped={timer.stopped} off={timer.off} onToggle={timer.toggle} onOff={timer.setOff} /></>;
  if (state.case.type === "interview") return <>
    {timerRow}
    <Discovery state={state} update={update} busy={busy === "submit"} err={err} setErr={setErr} send={send} /></>;

  if (state.case.type === "strategy" || state.case.type === "prd" || state.case.type === "critique") {
    const t = state.case.type, parts = state.parts ?? [];
    return <>
      {timerRow}
      <Written kind={t} c={state.case} text={why} parts={parts} busy={busy === "submit"} err={err}
        setText={(v) => update({ why: v })}
        setPart={(i, v) => update({ parts: PRD_BLANK.map((_, j) => (j === i ? v : parts[j] ?? "")) })}
        submit={() => send(t === "prd" ? prdAnswer(parts) : why.trim())} />
    </>;
  }

  const slots = [0, 1, 2].map((i) => picks[i]);
  return <>
    {timerRow}
    <div className="t3strip" role="group" aria-label="Your top three so far">
      <span className="label">Your top 3</span>
      {slots.map((id, i) => id ? <button type="button" key={i} className={"t3pill" + (peek === id ? " on" : "")} aria-expanded={peek === id} aria-controls="peek-pop" onClick={() => setPeek(peek === id ? null : id)}><b>{i + 1}</b><span>{name(id)}</span></button> : <span key={i} className="t3pill empty"><b>{i + 1}</b></span>)}
      {peek && items.find((x) => x.id === peek) && (() => { const it = items.find((x) => x.id === peek)!; const rank = picks.indexOf(it.id) + 1; return <div id="peek-pop" className="peekpop" role="region" aria-label="Picked item">
        <button type="button" className="item" aria-pressed="true" onClick={() => { toggle(it.id); setPeek(null); }}>
          <span className="rank" aria-hidden="true">{rank}</span>
          <span><b className="serif" style={{ fontSize: 19 }}>{it.name}</b><br /><span style={{ fontSize: 14, color: "var(--color-secondary)" }}>{it.detail}</span></span>
          <span className="sr">Rank {rank}. Tap to remove it from your top three.</span>
        </button>
        <p className="aside" style={{ margin: 0, fontSize: 13 }}>Tap it to take it out of your top three, then pick another below.</p>
      </div>; })()}
      {picks.length === 3 && <button type="button" className="link" onClick={() => { const el = document.getElementById("why-text"); el?.scrollIntoView({ block: "center", behavior: "smooth" }); el?.focus({ preventScroll: true }); }}>Write why &darr;</button>}
    </div>
    <div className="split">
      <section className="sheet main" aria-labelledby="case-title">
        <div className="stack" style={{ gap: 10 }}>
          <h1 id="case-title">{state.case.public.title}</h1>
          <p className="lead">{state.case.public.context}</p>
        </div>
        <TaskCard>Pick your top three in order, then say why.{state.case.public.question ? ` ${state.case.public.question}` : ""}</TaskCard>
        <div className="rule"><Label>Pick your top three, in order ({picks.length}/3)</Label></div>
        <div className="stack" style={{ gap: 12 }}>
          {items.map((it) => {
            const rank = picks.indexOf(it.id) + 1;
            return <button key={it.id} className="item" aria-pressed={rank > 0} onClick={() => toggle(it.id)}>
              <span className="rank" aria-hidden="true">{rank || it.id.toUpperCase().slice(0, 1)}</span>
              <span><b className="serif" style={{ fontSize: 19 }}>{it.name}</b><br /><span style={{ fontSize: 14, color: "var(--color-secondary)" }}>{it.detail}</span></span>
              {rank > 0 && <span className="sr">Rank {rank}</span>}
            </button>;
          })}
        </div>
      </section>
      <div className="side">
        <section className="sticker" style={{ position: "relative" }} aria-labelledby="top3"><Doodle />
          <h2 id="top3" style={{ fontSize: 26 }}>Your top three</h2>
          <ol className="top3">{slots.map((id, i) => id
            ? <li key={i}><b>{i + 1}</b>{name(id)}</li>
            : <li key={i} className="empty"><b>{i + 1}</b>{i === picks.length ? "Choose an item" : "\u2013"}</li>)}</ol>
        </section>
        <section className="sheet stack" aria-labelledby="why-h">
          <div><h2 id="why-h" className="asklabel" style={{ fontSize: 26 }}>Write your answer</h2></div>
          <textarea id="why-text" value={why} onChange={(e) => update({ why: e.target.value })} rows={6} maxLength={3000} aria-labelledby="why-h" placeholder="Name the trade-off. What did you leave out, and why?" />
          <p className="aside" style={{ margin: 0, fontSize: 14 }}>{why.trim().split(/\s+/).filter(Boolean).length} words &middot; draft saved on this device{why.trim().length < 20 ? ". Write a sentence or two to submit." : "."}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="submitbar">
            {!ready && <p className="aside" id="why-not" style={{ margin: 0, fontSize: 14 }}>{submitHint(picks.length, why)}</p>}
            <div className="subrow">
              <button type="button" className="btn2 askcoach" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>
              <button className="btn" aria-describedby={ready ? undefined : "why-not"} disabled={!ready || busy === "submit"} onClick={submit}>{busy === "submit" ? "Grading…" : "Submit answer"}</button>
            </div>
          </div>
        </section>
      </div>
    </div>
  </>;
}
