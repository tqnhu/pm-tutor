import { useEffect, useRef, useState } from "react";
import { Case, Kind, LEARNER, newCase, Result, reviseCase, submitAnswer } from "../api";
import { Bar, Doodle, Label, Tips, Title } from "../components/ui";
import ReportLink from "../components/Report";
import CaseStrip, { Bars, Figures, Story } from "../components/CaseStrip";
import { efforts, sentences } from "../caseText";
import Timer from "../components/Timer";
import { suggestedFor, useClock } from "../timer";
import Discovery from "./Discovery";
import Feedback, { type TimeUsed } from "./Feedback";
import Written, { BOXES, boxedAnswer, experimentAnswer, KIND_NAME, type WrittenKind } from "./Written";
import { useCoach } from "../coach/Coach";
import useIsDesktop from "../layout/useIsDesktop";
import type { CaseRequest } from "../components/CaseDaySheet";
import CaseDesktop from "../layout/desktop/Case";
import CasePhone from "../layout/phone/Case";
import { discard, pull, readLocal, Synced, useSync, push, writeLocal, type Note } from "../sync";

export type Saved = { case: Case; picks: string[]; why: string; parts?: string[]; startedAt: number; elapsed?: number; paused?: boolean; auto?: boolean; chat: { q: string; a: string }[]; left: number; summarising: boolean } & Synced;
const SYNCED = ["picks", "why", "parts", "summarising", "startedAt", "elapsed", "paused", "auto"];
/** Says what is still missing before Submit works. */
function submitHint(picked: number, why: string): string {
  const need = 3 - picked, short = why.trim().length < 20;
  if (need > 0 && short) return `Pick ${need} more item${need === 1 ? "" : "s"} and write a sentence to submit.`;
  if (need > 0) return `Pick ${need} more item${need === 1 ? "" : "s"} to submit.`;
  return "Write a sentence or two to submit.";
}

/** The case in progress. A graded one is only kept while its feedback is on screen, so it does not count. */
const inProgress = (type: string): Saved | null => {
  const s = readLocal<Saved>(type);
  return s?.graded ? null : s;
};
/** Seconds on the clock of a case in progress, or null when none is saved. */
export const draftSecs = (type: string): number | null => {
  const s = inProgress(type);
  return s ? Math.max(0, Math.round(s.elapsed ?? 0)) : null;
};
/** Whether a case of this type is already in progress, so a retake does not silently replace it. */
export const hasDraft = (type: string): boolean => inProgress(type) !== null;
/** Put a retake in the place Practice reads its case from. */
export const seedRetake = (c: Case) => {
  writeLocal(c.type, fresh(c));
};
const fresh = (c: Case): Saved => ({ case: c, picks: [], why: "", startedAt: Date.now(), chat: [], left: 10, summarising: false, rev: c.version });
const LOCK = "The coach opens again after your score, so the exercise stays fair.";
const draftOf = (s: Saved): string => {
  const t = s.case.type, items = s.case.public.items ?? [];
  if (t === "prioritization") return `${s.picks.map((p, i) => `${i + 1}. ${items.find((x) => x.id === p)?.name ?? p}`).join("\n")}\n${s.why}`.trim();
  if (t === "experiment") return experimentAnswer(s.picks[0], s.parts ?? []);
  const boxes = BOXES[t];
  return boxes ? boxedAnswer(boxes, s.parts ?? []) : t === "interview" ? "" : s.why;
};

const answerOf = (s: Saved): string => (s.case.type === "interview" ? s.why : draftOf(s));

export default function Practice({ goList, goHistory, kind, onResult, request }: { goList: () => void; goHistory?: () => void; kind: Kind; onResult?: (shown: boolean) => void; request?: CaseRequest }) {
  const slot = kind === "prioritization" ? "" : `.${kind}`; // each case type keeps its own draft and clock
  const load = () => inProgress(kind);
  const save = (s: Saved | null) => writeLocal(kind, s);
  // Asked for a new case from the plan: the one in progress stays saved until the new one is here.
  const wanted = useRef(request);
  const [state, setState] = useState<Saved | null>(() => (request ? null : load()));
  const [note, setNote] = useState<Note>("");
  const [busy, setBusy] = useState<"" | "check" | "case" | "submit">("");
  const [err, setErr] = useState("");
  const [limited, setLimited] = useState(false); // a daily limit refused the case: trying again today will not help
  const [listOpen, setListOpen] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const desktop = useIsDesktop();
  const seenKey = `pm-tutor.seen.${LEARNER}${slot}`;
  const finished = useRef(false); finished.current = !!result;
  useEffect(() => { onResult?.(!!result); }, [result]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (finished.current) writeLocal(kind, null); onResult?.(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const revision = state?.case.revision;
  const timer = useClock(revision ? null : state, // a revision is not timed
    (c) => update({ startedAt: c.startedAt, elapsed: c.elapsed, paused: c.paused, auto: c.auto }), !result, LEARNER, seenKey);
  const started = useRef(false);
  // The feedback a revision started from, and the unsent revision when the learner steps back to it.
  const [from, setFrom] = useState<{ state: Saved; result: Result; time: TimeUsed | null } | null>(null);
  const stash = useRef<Saved | null>(null);
  const [reviseErr, setReviseErr] = useState("");
  const [revising, setRevising] = useState(false);
  useCoach(state ? { sid: state.case.scenario_id, phase: result ? "feedback" : "case", label: state.case.public.title ?? KIND_NAME[state.case.type],
    draft: draftOf(state), locked: !result && state.case.type === "interview" ? LOCK : null } : null);

  const adopt = (n: Note) => { setState(load()); if (n) setNote(n); };
  useSync(kind, state, !result && busy === "" && !wanted.current, adopt);
  const begin = async (how = wanted.current) => {
    wanted.current = how;
    setBusy("case"); setErr(""); setLimited(false); setResult(null); setNote(""); setFrom(null); stash.current = null; setReviseErr("");
    try {
      const s = fresh(await newCase(kind, how));
      wanted.current = undefined;
      save(s); setState(s);
    } catch (e) { setErr((e as Error).message); setLimited((e as { status?: number }).status === 429); } finally { setBusy(""); }
  };
  /** Nothing here: pick up the case from another device, and only write a new one if there is none. */
  const start = async () => {
    setBusy("check"); setErr("");
    try { await pull(kind); } catch { setBusy(""); setErr("Could not check for a case in progress. Check your connection and try again."); return; }
    const s = load();
    if (s) { setState(s); setBusy(""); } else await begin();
  };
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (wanted.current) void begin();
    else if (!state) void start();
    else void pull(kind).then(adopt, () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const update = (patch: Partial<Saved>) => setState((s) => { if (!s) return s; const n = { ...s, ...patch, dirty: s.dirty || SYNCED.some((k) => k in patch) }; save(n); return n; });

  const time: TimeUsed | null = revision || timer.off || !state ? null : { secs: timer.secs, suggestedMin: suggestedFor(state.case.type), stopped: timer.stopped };
  /** Edit the graded answer: a copy of the case that starts with what was written. */
  const revise = async () => {
    if (!state || !result) return;
    setRevising(true); setReviseErr("");
    try {
      const s = stash.current ?? await reviseCase(state.case.scenario_id).then((c): Saved => (
        { ...fresh(c), picks: state.picks, why: state.why, parts: state.parts, dirty: true }));
      stash.current = null;
      setFrom({ state, result, time: from?.state === state ? from.time : time });
      save(s); setState(s); setResult(null); setErr("");
      window.scrollTo?.(0, 0);
    } catch (e) { setReviseErr((e as Error).message); } finally { setRevising(false); }
  };
  const backToFeedback = () => {
    if (!from) return;
    void push(kind); // the unsent revision is kept, here and for another device
    stash.current = state; setState(from.state); setResult(from.result);
  };

  if (result && state) return <Feedback onRevise={revise} revising={revising} reviseErr={reviseErr} answer={answerOf(state)} result={result} metrics={state.case.public.metrics} items={state.case.public.items ?? []} time={from && state === from.state ? from.time : time} onNext={() => { save(null); setState(null); setResult(null); started.current = true; wanted.current = undefined; void begin(); }} onDone={() => { save(null); setState(null); setResult(null); goList(); }} />;
  if (!state && note === "gone" && !busy && !err) return <><Title title="Practice" /><p className="note3" role="status">This case was finished or closed on your other device.</p><button className="btn" onClick={() => void begin()}>Write a new case</button></>;
  if (busy === "check") return <p className="aside">Loading…</p>;
  if (busy === "case" && wanted.current?.ready) return <p className="aside">Loading…</p>;
  if (busy === "case" || (!state && !err)) return <><Title title="Writing your case" sub={wanted.current?.personal ? "It is written for your job, then checked. If you leave, it waits under Practice." : "Checking it reads fairly before you see it. About 20 seconds."} /><div className="sheet" aria-busy="true"><Bar pct={35} /></div></>;
  if (!state && wanted.current) return <><Title title="Practice" /><p className="err" role="alert">{err}</p>
    <div className="actions">
      {!limited && !wanted.current.ready && <button className="btn inline" onClick={() => void begin()}>Try again</button>}
      {wanted.current.ready
        ? <button className="btn inline" onClick={() => void begin({ personal: true })}>Write my case</button>
        : <button className="btn2" onClick={() => void begin({ ready: true })}>Use a ready-made case</button>}
      <button className="btn2" onClick={goList}>Back</button>
    </div></>;
  if (!state) return <><Title title="Practice" /><p className="err" role="alert">{err}</p>
    {limited
      ? <div className="actions"><button className="btn inline" onClick={goList}>Back</button>{goHistory && <button className="btn2" onClick={goHistory}>Open History</button>}</div>
      : <button className="btn" onClick={start}>Try again</button>}</>;

  const { picks, why } = state;
  // After reporting a fresh case: drop it and its draft, and start another of the same sort. Not for a retake or revision.
  const another = state.case.retake || revision ? undefined : () => {
    const how = state.case.public.for_job ? { personal: true } : undefined;
    discard(kind); setState(null); void begin(how);
  };
  const items = state.case.public.items ?? [];
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const toggle = (id: string) => {
    const next = picks.includes(id) ? picks.filter((p) => p !== id) : picks.length < 3 ? [...picks, id] : picks;
    update({ picks: next });
    setPeek(null);
    if (next.length === 3) setListOpen(false); // three picked: fold the list away
  };
  const folded = !desktop && picks.length === 3 && !listOpen; // the desktop list is always shown
  const ready = picks.length === 3 && why.trim().length >= 20;
  const send = async (answer: string) => {
    setBusy("submit"); setErr("");
    try {
      const r = await submitAnswer(state.case.scenario_id, answer);
      const done = readLocal<Saved>(kind);
      if (done) save({ ...done, graded: true, dirty: false }); // kept until the feedback is left, but no longer synced
      setResult(r);
    } catch (e) {
      setErr((e as Error).message);
      await pull(kind).then(adopt, () => {}); // it may have been submitted on another device
    } finally { setBusy(""); }
  };
  const submit = () => send(`My top three, in order:\n${picks.map((p, i) => `${i + 1}. ${name(p)}`).join("\n")}\n\nWhy: ${why.trim()}`);

  const timerRow = <>
    {state.case.public.for_job && <div><span className="pill live">For your job ad</span></div>}
    {note === "updated" && <p className="note3" role="status">Updated with what you did on your other device.</p>}
    {revision && from && <div className="revtop"><button type="button" className="link backlink" onClick={backToFeedback}>&larr; Back to feedback</button></div>}
    {state.case.retake && <p className="note3" role="note"><b>Retake, attempt {state.case.retake.attempt_no}.</b> It will not change your mastery or review dates. The answer key stays hidden until you submit.</p>}
    {!revision && <Timer label={`${KIND_NAME[state.case.type]} · ${state.case.difficulty}`} secs={timer.secs} suggestedMin={suggestedFor(state.case.type)}
      paused={timer.paused} auto={timer.auto} stopped={timer.stopped} off={timer.off} onToggle={timer.toggle} onOff={timer.setOff} />}</>;
  if (state.case.type === "interview") return <>
    {timerRow}
    <Discovery state={state} update={update} busy={busy === "submit"} err={err} setErr={setErr} send={send} refresh={() => pull(kind).then(adopt, () => {})} onAnother={another} /></>;

  if (state.case.type !== "prioritization") {
    const t: WrittenKind = state.case.type, parts = state.parts ?? [], boxes = BOXES[t];
    return <>
      {timerRow}
      <Written kind={t} c={state.case} pick={picks[0]} setPick={(id) => update({ picks: [id] })} text={why} parts={parts} busy={busy === "submit"} err={err}
        setText={(v) => update({ why: v })}
        setPart={(i, v) => update({ parts: (boxes ?? []).map((_, j) => (j === i ? v : parts[j] ?? "")) })}
        submit={() => send(boxes ? answerOf(state) : why.trim())} onAnother={another} />
    </>;
  }

  const slots = [0, 1, 2].map((i) => picks[i]);
  const said = sentences(state.case.public.context);
  const where = said.find((t) => /^you are (the |a |an )?(product manager|pm)\b/i.test(t));
  const rest = said.filter((t) => t !== where).join(" ");
  const effort = efforts(items);
  const summary = picks.length === 3 && <div className="t3sum" role="group" aria-label="Your top three">
          {slots.map((id, i) => <button type="button" key={id} className={"t3pill" + (folded && peek === id ? " on" : "")} aria-expanded={folded ? peek === id : undefined} aria-controls="peek-card" onClick={() => { if (!folded) return; setPeek(peek === id ? null : id); }}><b>{i + 1}</b><span>{name(id)}</span></button>)}
          <button type="button" className="t3act" aria-expanded={!folded} aria-controls="item-list" onClick={() => { setListOpen((o) => !o); setPeek(null); }}>{folded ? "Change" : "Done"} <span aria-hidden="true">{folded ? "\u25be" : "\u25b4"}</span></button>
          {folded && peek && items.find((x) => x.id === peek) && (() => { const it = items.find((x) => x.id === peek)!; return <div id="peek-card" className="peekcard" role="region" aria-label="Picked option">
            <span className="rank" aria-hidden="true">{picks.indexOf(it.id) + 1}</span>
            <span><b className="serif">{it.name}</b><br /><span className="pdetail">{it.detail}</span></span>
          </div>; })()}
        </div>;
  const list = <div id="item-list" className={"stack itemlist" + (folded ? " folded" : "")} style={{ gap: 12 }}>
          {items.map((it) => {
            const rank = picks.indexOf(it.id) + 1;
            return <button key={it.id} className="item" aria-pressed={rank > 0} onClick={() => toggle(it.id)}>
              <span className="rank" aria-hidden="true">{rank || it.id.toUpperCase().slice(0, 1)}</span>
              <span><b className="serif" style={{ fontSize: 19 }}>{it.name}</b><br /><span style={{ fontSize: 14, color: "var(--color-secondary)" }}>{it.detail}</span></span>
              {rank > 0 && <span className="sr">Rank {rank}</span>}
            </button>;
          })}
        </div>;
  const brief = <CaseStrip title={<h1 id="case-title">{state.case.public.title}</h1>} where={where} text={[state.case.public.context, ...items.map((i) => `${i.name}: ${i.detail}`)]}
          context={<>
            <Story text={rest} />
            <div className="rule"><Label>Pick your top three, in order ({picks.length}/3)</Label></div>
            {!desktop && summary}
            {list}
            {effort.length > 0 && <Bars title="Time each takes" max={Math.max(...effort.map((e) => e.value))}
              rows={effort.map((e) => ({ label: e.name, value: e.value, shown: `${e.value} ${e.unit}${e.value === 1 ? "" : "s"}` }))} />}
            <Figures text={rest} />
          </>}
          question={`Pick your top three in order, then say why.${state.case.public.question ? ` ${state.case.public.question}` : ""}`}
          steps={["Pick your top three, in order", "Say why"]} />;
  const topThree = <section className="sticker" style={{ position: "relative" }} aria-labelledby="top3"><Doodle />
          <h2 id="top3" style={{ fontSize: 26 }}>Your top three</h2>
          <ol className="top3">{slots.map((id, i) => id
            ? <li key={i}><b>{i + 1}</b>{name(id)}</li>
            : <li key={i} className="empty"><b>{i + 1}</b>{i === picks.length ? "Choose an item" : "\u2013"}</li>)}</ol>
        </section>;
  const answer = <section className="sheet stack" aria-labelledby="why-h">
          <div><h2 id="why-h" className="asklabel" style={{ fontSize: 26 }}>{revision ? "Revise your answer" : "Write your answer"}</h2></div>
          <textarea id="why-text" value={why} onChange={(e) => update({ why: e.target.value })} rows={6} maxLength={3000} aria-labelledby="why-h" placeholder="Name the trade-off. What did you leave out, and why?" />
          <p className="aside" style={{ margin: 0, fontSize: 14 }}>{why.trim().split(/\s+/).filter(Boolean).length} words &middot; draft saved{why.trim().length < 20 ? ". Write a sentence or two to submit." : "."}</p>
          {err && <p className="err" role="alert">{err}</p>}
          <div className="submitbar">
            {!ready && <p className="aside" id="why-not" style={{ margin: 0, fontSize: 14 }}>{submitHint(picks.length, why)}</p>}
            <div className="subrow">
              {!desktop && <button type="button" className="btn2 askcoach" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>}
              <button className="btn" aria-describedby={ready ? undefined : "why-not"} disabled={!ready || busy === "submit"} onClick={submit}>{busy === "submit" ? "Grading…" : revision ? "Submit revision" : "Submit answer"}</button>
            </div>
          </div>
          <ReportLink at={{ scenario_id: state.case.scenario_id }} targets={["case"]} label="Report this case" forJob={state.case.public.for_job} onAnother={another} />
        </section>;
  return <>
    {timerRow}
    {desktop
      ? <CaseDesktop brief={brief} tips={revision && <Tips tips={revision.tips} />} topThree={topThree} answer={answer} />
      : <CasePhone brief={brief} tips={revision && <Tips tips={revision.tips} />} answer={answer} />}
  </>;
}
