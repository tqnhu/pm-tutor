import { useEffect, useRef, useState } from "react";
import { Case, Kind, LEARNER, newCase, Result, submitAnswer } from "../api";
import { Bar, Doodle, Label, Link, Pill, Steps, Title } from "../components/ui";
import Discovery from "./Discovery";
import Feedback from "./Feedback";
import Written, { KIND_NAME, LABELS, prdAnswer } from "./Written";
import { useCoach } from "../coach/Coach";

let slot = ""; // each case type keeps its own draft and clock
const key = () => `pm-tutor.practice.${LEARNER}${slot}`; // per learner, so a shared device keeps drafts apart
export type Saved = { case: Case; picks: string[]; why: string; parts?: string[]; startedAt: number; elapsed?: number; paused?: boolean; chat: { q: string; a: string }[]; left: number; summarising: boolean };
const load = (): Saved | null => { try { return JSON.parse(localStorage.getItem(key()) || "null"); } catch { return null; } };
const save = (s: Saved | null) => { try { s ? localStorage.setItem(key(), JSON.stringify(s)) : localStorage.removeItem(key()); } catch { /* storage unavailable */ } };
const PRD_BLANK = ["", "", "", ""];
const LOCK = "The coach opens again after your score, so the exercise stays fair.";
const draftOf = (s: Saved): string => {
  const t = s.case.type, items = s.case.public.items ?? [];
  if (t === "prioritization") return `${s.picks.map((p, i) => `${i + 1}. ${items.find((x) => x.id === p)?.name ?? p}`).join("\n")}\n${s.why}`.trim();
  return t === "prd" ? prdAnswer(s.parts ?? []) : t === "interview" ? "" : s.why;
};
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Practice({ goProgress, kind }: { goProgress: () => void; kind: Kind }) {
  slot = kind === "prioritization" ? "" : `.${kind}`;
  const [state, setState] = useState<Saved | null>(load);
  const [busy, setBusy] = useState<"" | "case" | "submit">("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [showTimer, setShowTimer] = useState(true);
  // startedAt is when the clock last started; elapsed holds the seconds before a pause.
  const seconds = (s: Saved | null) => (s ? (s.elapsed ?? 0) + (s.paused ? 0 : Math.floor((Date.now() - s.startedAt) / 1000)) : 0);
  const [secs, setSecs] = useState(() => seconds(state));
  const started = useRef(false);
  useCoach(state ? { sid: state.case.scenario_id, phase: result ? "feedback" : "case", label: state.case.public.title ?? KIND_NAME[state.case.type],
    draft: draftOf(state), locked: !result && state.case.type === "interview" ? LOCK : null } : null);

  const begin = async () => {
    setBusy("case"); setErr(""); setResult(null);
    try {
      const c = await newCase(kind);
      const s: Saved = { case: c, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false };
      save(s); setState(s); setSecs(0);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  useEffect(() => { if (!state && !started.current) { started.current = true; void begin(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!state || result) return; setSecs(seconds(state)); if (state.paused) return; const t = setInterval(() => setSecs(seconds(state)), 1000); return () => clearInterval(t); }, [state, result]); // eslint-disable-line react-hooks/exhaustive-deps

  const togglePause = () => setState((s) => {
    if (!s) return s;
    const n: Saved = s.paused ? { ...s, paused: false, startedAt: Date.now() } : { ...s, paused: true, elapsed: seconds(s) };
    save(n); return n;
  });
  const update = (patch: Partial<Saved>) => setState((s) => { if (!s) return s; const n = { ...s, ...patch }; save(n); return n; });

  if (result && state) return <Feedback result={result} items={state.case.public.items ?? []} onNext={() => { save(null); setState(null); setResult(null); started.current = true; void begin(); }} onDone={() => { save(null); setState(null); setResult(null); goProgress(); }} />;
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

  const timer = <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 20px", alignItems: "center" }}>
      <Label>{KIND_NAME[state.case.type]} &middot; {state.case.difficulty}</Label>
      {showTimer ? <Pill live={!state.paused}>{clock(secs)}{state.paused ? " · paused" : ""}</Pill> : <span />}
      <Link onClick={togglePause}>{state.paused ? "Resume timer" : "Pause timer"}</Link>
      <Link onClick={() => setShowTimer(!showTimer)}>{showTimer ? "Hide timer" : "Show timer"}</Link>
    </div>;
  if (state.case.type === "interview") return <>
    <Steps at={2} labels={["Read the case", "Ask the customer", "Get feedback"]} />{timer}
    <Discovery state={state} update={update} busy={busy === "submit"} err={err} setErr={setErr} send={send} /></>;

  if (state.case.type === "strategy" || state.case.type === "prd" || state.case.type === "critique") {
    const t = state.case.type, parts = state.parts ?? [];
    return <>
      <Steps at={2} labels={LABELS[t]} />{timer}
      <Written kind={t} c={state.case} text={why} parts={parts} busy={busy === "submit"} err={err}
        setText={(v) => update({ why: v })}
        setPart={(i, v) => update({ parts: PRD_BLANK.map((_, j) => (j === i ? v : parts[j] ?? "")) })}
        submit={() => send(t === "prd" ? prdAnswer(parts) : why.trim())} />
    </>;
  }

  const slots = [0, 1, 2].map((i) => picks[i]);
  return <>
    <Steps at={2} labels={["Read the case", "Rank and explain", "Get feedback"]} />
    {timer}
    <div className="split">
      <section className="sheet main" aria-labelledby="case-title">
        <div className="stack" style={{ gap: 10 }}>
          <h1 id="case-title">{state.case.public.title}</h1>
          <p className="lead">{state.case.public.context}</p>
        </div>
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
          <div><h2 id="why-h" style={{ fontSize: 26 }}>Why this order?</h2><p className="aside" style={{ fontSize: 16, marginTop: 4 }}>What are you leaving out, and what does it cost?</p></div>
          <textarea value={why} onChange={(e) => update({ why: e.target.value })} rows={6} maxLength={3000} aria-labelledby="why-h" placeholder="Name the trade-off. What did you leave out, and why?" />
          <p className="aside" style={{ margin: 0, fontSize: 14 }}>{why.trim().split(/\s+/).filter(Boolean).length} words &middot; draft saved on this device{why.trim().length < 20 ? ". Write a sentence or two to submit." : "."}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn" disabled={!ready || busy === "submit"} onClick={submit}>{busy === "submit" ? "Grading…" : "Submit for feedback"}</button>
        </section>
      </div>
    </div>
  </>;
}
