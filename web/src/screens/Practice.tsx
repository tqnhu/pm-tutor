import { useEffect, useRef, useState } from "react";
import { askCustomer, Case, Kind, LEARNER, newCase, Result, submitAnswer } from "../api";
import { Bar, Link, Pill, Title } from "../components/ui";
import Discovery from "./Discovery";
import Feedback from "./Feedback";

const key = () => `pm-tutor.practice.${LEARNER}`; // per learner, so a shared device keeps drafts apart
export type Saved = { case: Case; picks: string[]; why: string; startedAt: number; chat: { q: string; a: string }[]; left: number; summarising: boolean };
const load = (): Saved | null => { try { return JSON.parse(localStorage.getItem(key()) || "null"); } catch { return null; } };
const save = (s: Saved | null) => { try { s ? localStorage.setItem(key(), JSON.stringify(s)) : localStorage.removeItem(key()); } catch { /* storage unavailable */ } };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Practice({ goToday, kind }: { goToday: () => void; kind: Kind }) {
  const [state, setState] = useState<Saved | null>(load);
  const [busy, setBusy] = useState<"" | "case" | "submit">("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [showTimer, setShowTimer] = useState(true);
  const [secs, setSecs] = useState(() => (state ? Math.floor((Date.now() - state.startedAt) / 1000) : 0));
  const started = useRef(false);

  const begin = async () => {
    setBusy("case"); setErr(""); setResult(null);
    try {
      const c = await newCase(kind);
      const s: Saved = { case: c, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false };
      save(s); setState(s); setSecs(0);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  useEffect(() => { if (!state && !started.current) { started.current = true; void begin(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!state || result) return; const t = setInterval(() => setSecs(Math.floor((Date.now() - state.startedAt) / 1000)), 1000); return () => clearInterval(t); }, [state, result]);

  const update = (patch: Partial<Saved>) => setState((s) => { if (!s) return s; const n = { ...s, ...patch }; save(n); return n; });

  if (result && state) return <Feedback result={result} items={state.case.public.items ?? []} onNext={() => { save(null); setState(null); setResult(null); started.current = true; void begin(); }} onDone={() => { save(null); setState(null); setResult(null); goToday(); }} />;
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

  const timer = <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <span className="label">{state.case.type === "interview" ? "Interview" : "Case"} &middot; {state.case.difficulty}</span>
      {showTimer ? <Pill live>{clock(secs)}</Pill> : <span />}
      <Link onClick={() => setShowTimer(!showTimer)}>{showTimer ? "Hide timer" : "Show timer"}</Link>
    </div>;
  if (state.case.type === "interview") return <>{timer}<Discovery state={state} update={update} busy={busy === "submit"} err={err} setErr={setErr} send={send} /></>;

  return <>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
      <span className="label">Case &middot; {state.case.difficulty}</span>
      {showTimer ? <Pill live>{clock(secs)}</Pill> : <span />}
      <Link onClick={() => setShowTimer(!showTimer)}>{showTimer ? "Hide timer" : "Show timer"}</Link>
    </div>
    <div className="sheet stack">
      <h1>{state.case.public.title}</h1>
      <p style={{ margin: 0 }}>{state.case.public.context}</p>
    </div>
    <div className="stack">
      <div className="label">Pick your top three, in order ({picks.length}/3)</div>
      {items.map((it) => {
        const rank = picks.indexOf(it.id) + 1;
        return <button key={it.id} className="item" aria-pressed={rank > 0} onClick={() => toggle(it.id)}>
          <span className="rank" aria-hidden="true">{rank || ""}</span>
          <span><b className="serif">{it.name}</b><br /><span className="aside" style={{ fontSize: 15, margin: 0 }}>{it.detail}</span></span>
          {rank > 0 && <span className="sr">Rank {rank}</span>}
        </button>;
      })}
    </div>
    <label className="stack"><span className="label">Why this order?</span>
      <textarea value={why} onChange={(e) => update({ why: e.target.value })} rows={5} maxLength={3000} placeholder="Name the trade-off. What did you leave out, and why?" />
    </label>
    <p className="aside" style={{ margin: 0 }}>Draft saved on this device{why.trim().length < 20 ? ". Write a sentence or two to submit." : "."}</p>
    {err && <p className="err" role="alert">{err}</p>}
    <button className="btn" disabled={!ready || busy === "submit"} onClick={submit}>{busy === "submit" ? "Grading…" : "Submit answer"}</button>
  </>;
}
