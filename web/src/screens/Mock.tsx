import CaseStrip, { Story, Who } from "../components/CaseStrip";
import FeedbackFooter from "./FeedbackFooter";
import ReportLink from "../components/Report";
import LessonLink from "../lessons/LessonLink";
import { WEAK_SCORE } from "../lessons";
import useIsDesktop from "../layout/useIsDesktop";
import FeedbackDesktop from "../layout/desktop/Feedback";
import FeedbackPhone from "../layout/phone/Feedback";
import { useEffect, useRef, useState } from "react";
import { useCoach } from "../coach/Coach";
import { discard, pull, readLocal, Synced, useSync, writeLocal, type Note } from "../sync";
import { finishMock, LEARNER, mockAnswer, MockKind, MockResult, MOCK_KINDS, startMock, startPushback } from "../api";
import { Bar, Label, Num, Pill } from "../components/ui";
import type { CaseRequest } from "../components/CaseDaySheet";
import { scoreHeadline } from "../lib";
import { MicButton, ReadAloudToggle, ReadControl } from "../components/Voice";
import { join, useDictation, useReadAloud } from "../voice";

export type Mode = MockKind | "pushback";
export type SavedMock = { sid: string; kind: Mode; role: string; setting: string; turns: { q: string; a: string }[]; pending: string; done: boolean; who?: string; title?: string; reply?: string; forJob?: boolean } & Synced;
type Saved = SavedMock;
const slotFor = (push: boolean) => (push ? "pushback" : "mock");
const read = (push: boolean) => readLocal<Saved>(slotFor(push));
const write = (push: boolean, s: Saved | null) => writeLocal(slotFor(push), s);
export const hasSavedMock = () => read(false) !== null;
export const hasSavedPushback = () => read(true) !== null;
/** Throw away a saved pushback exercise (the Quit choice in the leave sheet). */
export const discardPushback = () => discard("pushback");
const kindLabel = (k: Mode) => k === "pushback" ? "Stakeholder pushback" : MOCK_KINDS.find((x) => x.id === k)?.label ?? k;
const maxFor = (k: Mode) => (k === "pushback" ? 4 : 5);

export default function Mock({ kind, onExit, onAgain, request }: { kind: Mode; onExit: () => void; onAgain?: () => void; request?: CaseRequest }) {
  const push = kind === "pushback", MAX = maxFor(kind);
  // Asked for a new exercise from the plan: the one in progress stays saved until the new one is here.
  const wanted = useRef(request);
  const [s, setS] = useState<Saved | null>(() => (request ? null : read(push)));
  const [note, setNote] = useState<Note>("");
  const draft = s?.reply ?? "";
  const setDraft = (v: string | ((d: string) => string)) => setS((p) => {
    if (!p) return p;
    const n = { ...p, reply: typeof v === "function" ? v(p.reply ?? "") : v, dirty: true };
    write(push, n); return n;
  });
  const [busy, setBusy] = useState<"" | "check" | "start" | "send" | "finish">("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<MockResult | null>(null);
  const began = useRef(false);
  useCoach(s ? { sid: s.sid, phase: result ? "feedback" : "case", label: s.title ?? kindLabel(kind),
    locked: result ? null : "The coach opens again after your score, so the exercise stays fair." } : null);
  const end = useRef<HTMLDivElement>(null);
  const qref = useRef<HTMLDivElement>(null);
  const dict = useDictation((t) => setDraft((d) => join(d, t)));
  const aloud = useReadAloud(LEARNER);
  // Read each new question aloud when the learner has asked for it (never while they are speaking).
  useEffect(() => { if (aloud.on && s?.pending && !s.done && !dict.listening) aloud.say(s.pending); }, [s?.pending, aloud.on]); // eslint-disable-line react-hooks/exhaustive-deps

  const adopt = (n: Note) => { setS(read(push)); if (n) setNote(n); };
  useSync(slotFor(push), s, !result && busy === "" && !wanted.current, adopt);
  const begin = async () => {
    setBusy("start"); setErr(""); setNote("");
    try {
      let n: Saved;
      if (kind === "pushback") {
        const m = await startPushback(wanted.current?.personal);
        n = { forJob: m.public.for_job, sid: m.scenario_id, kind, role: m.public.stakeholder_role, setting: m.public.situation, turns: [], pending: m.public.opening_message, done: false, who: m.public.stakeholder_name, title: m.public.title, rev: m.version };
      } else {
        const m = await startMock(kind);
        n = { sid: m.scenario_id, kind: m.public.kind, role: m.public.role, setting: m.public.setting, turns: [], pending: m.public.opening_question, done: false, rev: m.version };
      }
      wanted.current = undefined;
      write(push, n); setS(n);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  /** Nothing here: pick up the conversation from another device, and only start a new one if there is none. */
  const start = async () => {
    setBusy("check"); setErr("");
    try { await pull(slotFor(push)); } catch { setBusy(""); setErr("Could not check for one in progress. Check your connection and try again."); return; }
    const found = read(push);
    if (found) { setS(found); setBusy(""); } else await begin();
  };
  useEffect(() => {
    if (began.current) return;
    began.current = true;
    if (wanted.current) void begin();
    else if (!s) void start();
    else void pull(slotFor(push)).then(adopt, () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (s && (s.turns.length > 0 || push)) (qref.current ?? end.current)?.scrollIntoView({ block: push ? "nearest" : "center" }); }, [s?.turns.length, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const quiet = () => { dict.stop(); aloud.stop(); };
  const leave = () => { quiet(); discard(slotFor(push)); onExit(); };
  const again = () => { quiet(); discard(slotFor(push)); (onAgain ?? onExit)(); };
  const send = async () => {
    if (!s || !draft.trim()) return;
    quiet(); setBusy("send"); setErr("");
    try {
      const r = await mockAnswer(s.sid, draft.trim(), s.turns.length);
      const n: Saved = { ...(read(push) ?? s), turns: [...s.turns, { q: s.pending, a: draft.trim() }], pending: r.done ? "" : r.interviewer, done: r.done, reply: "", dirty: true };
      write(push, n); setS(n);
    } catch (e) {
      setErr((e as Error).message);
      await pull(slotFor(push)).then(adopt, () => {}); // another device may have answered first
    } finally { setBusy(""); }
  };
  const finish = async () => {
    if (!s) return;
    quiet(); setBusy("finish"); setErr("");
    try { const r = await finishMock(s.sid); write(push, null); setResult(r); } catch (e) {
      setErr((e as Error).message);
      await pull(slotFor(push)).then(adopt, () => {});
    } finally { setBusy(""); }
  };

  if (result) return <MockFeedback r={result} onDone={leave} onAgain={again} />;
  const who = s?.who ?? "Interviewer";
  if (!s && note === "gone" && !busy && !err) return <><h1>{push ? "Stakeholder pushback" : "Mock interview"}</h1><p className="note3" role="status">This one was finished or closed on your other device.</p><div className="actions"><button className="btn inline" onClick={begin}>Start a new one</button><button className="btn2" onClick={onExit}>Back</button></div></>;
  if (!s && busy === "check") return <p className="aside">Loading…</p>;
  if (!s) return busy === "start" || !err
    ? <><div><h1>{push ? "Setting up your exercise" : "Setting up your interview"}</h1><p className="aside">{push ? "Writing the stakeholder's objection and checking it is fair." : "Writing the first question and checking it is fair."} About 20 seconds.</p></div><div className="sheet" aria-busy="true"><Bar pct={35} /></div></>
    : <><h1>{push ? "Stakeholder pushback" : "Mock interview"}</h1><p className="err" role="alert">{err}</p><div className="actions"><button className="btn inline" onClick={() => void (wanted.current ? begin() : start())}>Try again</button><button className="btn2" onClick={wanted.current ? onExit : leave}>Back</button></div></>;

  const n = s.turns.length;
  return <div className={"split" + (push ? " pb" : " mockint")}>
    <div className="main">
      {note === "updated" && <p className="note3" role="status">Updated with what you did on your other device.</p>}
      {push
        ? <div className="pushtop trow" style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "center" }}>
            <Pill className="rolepill">{s.role}</Pill>
            {s.forJob && <Pill live>For your job ad</Pill>}
            <Pill live>{s.done ? `All ${MAX} sent` : `Reply ${n + 1} of ${MAX}`}</Pill>
            {aloud.supported && !s.done && <span className="pushaloud"><ReadAloudToggle on={aloud.on} onChange={aloud.setOn} /></span>}
          </div>
        : null}
      <section className="sheet stack" aria-label={push ? "Stakeholder pushback" : "Mock interview"} style={{ gap: 18 }}>
        {push ? <>
        <h1 style={{ fontSize: 28 }}>{push ? s.title : `${kindLabel(s.kind)} mock`}</h1>
        {!push && <div className="mockdots" role="img" aria-label={`${s.done ? MAX : n} of ${MAX} answered`}>{Array.from({ length: MAX }, (_, i) => <i key={i} className={i < (s.done ? MAX : n) ? "on" : i === n ? "now" : ""} />)}</div>}
        {(() => { const ctx = <CaseStrip text={[s.setting]}
          context={<><Story text={s.setting} /><Who name={push ? `${who}, ${s.role}` : "Interviewer"}>
            <p>{push ? `You are speaking with ${who}, the ${s.role.toLowerCase()}. No hints, and you get feedback after reply ${MAX}.` : `The interviewer asks ${MAX} questions and gives no hints until the end.`}</p></Who></>}
          question={push ? "Reply as you would in the meeting: hold your position with evidence and name the trade-off." : "Answer each question as you would in the interview: be specific about what you did and why."}
          steps={push ? [`Reply, up to ${MAX} times`, "Read your feedback on three stakeholder skills"] : [`Answer ${MAX} questions`, "Get your feedback"]} />;
          return push || n === 0 ? ctx : <details className="ctxfold"><summary>Context and your task</summary><div className="stack" style={{ gap: 14 }}>{ctx}</div></details>; })()}
        </> : <div className="mockhead">
          <div className="mocktop">
            <button type="button" className="link backlink" onClick={leave}>&larr; Interview prep</button>
            <Pill live>{s.done ? `All ${MAX} answered` : `Question ${n + 1} of ${MAX}`}</Pill>
          </div>
        <h1 style={{ fontSize: 28 }}>{push ? s.title : `${kindLabel(s.kind)} mock`}</h1>
        {!push && <div className="mockdots" role="img" aria-label={`${s.done ? MAX : n} of ${MAX} answered`}>{Array.from({ length: MAX }, (_, i) => <i key={i} className={i < (s.done ? MAX : n) ? "on" : i === n ? "now" : ""} />)}</div>}
        {(() => { const ctx = <CaseStrip text={[s.setting]}
          context={<><Story text={s.setting} /><Who name={push ? `${who}, ${s.role}` : "Interviewer"}>
            <p>{push ? `You are speaking with ${who}, the ${s.role.toLowerCase()}. No hints, and you get feedback after reply ${MAX}.` : `The interviewer asks ${MAX} questions and gives no hints until the end.`}</p></Who></>}
          question={push ? "Reply as you would in the meeting: hold your position with evidence and name the trade-off." : "Answer each question as you would in the interview: be specific about what you did and why."}
          steps={push ? [`Reply, up to ${MAX} times`, "Read your feedback on three stakeholder skills"] : [`Answer ${MAX} questions`, "Get your feedback"]} />;
          return push || n === 0 ? ctx : <details className="ctxfold"><summary>Context and your task</summary><div className="stack" style={{ gap: 14 }}>{ctx}</div></details>; })()}
        </div>}
        <div className="rule"><Label>The conversation</Label></div>
        <div className="stack" style={{ gap: 14 }} aria-live="polite">
          {s.turns.map((t, i) => <div key={i} className="stack" style={{ gap: 10 }}>
            <div className="reply"><Label>{who}</Label><div>{t.q}</div></div>
            <div className="note"><Label>You</Label><div style={{ whiteSpace: "pre-wrap" }}>{t.a}</div></div></div>)}
          {s.pending && <div className="reply" ref={qref}><Label>{who}</Label><div>{s.pending}</div>{push && aloud.supported && !s.done && <ReadControl speaking={aloud.speaking} onPlay={() => { dict.stop(); aloud.say(s.pending); }} onStop={aloud.stop} />}</div>}
          {busy === "send" && <p className="aside" aria-busy="true" style={{ margin: 0 }}>{push ? `${who} is typing…` : "The interviewer is thinking…"}</p>}
          <div ref={end} />
        </div>
      </section>
      {s.done
        ? <section className="submitbar stack finishbar" aria-label="Finish"><h2>{push ? "That was the last reply" : "That was the last question"}</h2>
            <p className="aside" style={{ margin: 0 }}>{push ? "Your replies are saved." : "Your answers are saved."} Grading takes about 20 seconds. The coach opens again after your score.</p>
            {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
            <div className="actions"><button className="btn inline" disabled={busy === "finish"} onClick={finish}>{busy === "finish" ? "Grading…" : "Get my feedback"}</button></div></section>
        : <section className="stack" aria-label="Your answer" style={{ gap: 10 }}>
          <div className="submitbar stack" style={{ gap: 10 }}>
            <label className="label" htmlFor="mock-answer">{push ? `Your reply \u00b7 ${MAX - n} left` : "Your answer"}</label>
            {dict.listening
              ? <div className="vlive" role="textbox" aria-readonly="true" aria-label="What you are saying" aria-live="polite">{draft}{draft && dict.interim.trim() ? " " : ""}<span className="interim">{dict.interim.trim()}</span><span className="caret" aria-hidden="true" /></div>
              : <textarea id="mock-answer" rows={push ? 6 : 3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={push ? "Listen, hold your position with evidence, and say what the trade-off is." : "Be specific: what you did, what the numbers were, what happened next."} disabled={busy === "send"} />}
            {dict.listening
              ? <span className="recnow"><i aria-hidden="true" />Listening…</span>
              : dict.supported
                ? push && <span className="note2 pbnote">{draft.trim() ? "Check the text and fix any mis-heard words, then send. Tap the mic to add more." : "Tap the mic and speak. You can still type."} Your browser may send your voice to its speech service.</span>
                : <p className="note2 pbnote">Voice answers need Chrome, Edge or Safari. You can still type.</p>}
            {(err || dict.error) && <p className="err" role="alert" style={{ margin: 0 }}>{err || dict.error}</p>}
            {push && <p className="aside pbnote" style={{ margin: 0, fontSize: 14 }}>{`After reply ${MAX} you get feedback on three stakeholder skills.`}</p>}
            <div className="actions subrow">
              {dict.supported && <MicButton listening={dict.listening} onStart={() => { aloud.stop(); dict.start(); }} onStop={dict.stop} label={draft.trim() ? "Add to your answer by voice" : "Answer by voice"} />}
              <button className="btn inline" disabled={!draft.trim() || busy === "send" || dict.listening} onClick={send}>{push ? "Send reply" : "Send answer"}</button>
              {push && <button className="link quitlink" onClick={leave}>Quit</button>}
            </div>
          </div>
          </section>}
      <ReportLink at={{ scenario_id: s.sid }} targets={["case"]} forJob={s.forJob} label={push ? "Report this exercise" : "Report this interview"} />
    </div>
  </div>;
}

type Range = { start: number; end: number; n: number };
/** Numbered marks on the words each score quoted. Quotes the grader returned are checked to be exact, so a miss just shows no mark. */
export function ranges(text: string, quotes: string[]): Range[] {
  const found: Range[] = [];
  quotes.forEach((q, i) => {
    const at = text.toLowerCase().indexOf(q.trim().toLowerCase());
    if (q.trim() && at >= 0) found.push({ start: at, end: at + q.trim().length, n: i + 1 });
  });
  found.sort((a, b) => a.start - b.start);
  return found.filter((r, i) => i === 0 || r.start >= found[i - 1].end);
}
export function Marked({ text, quotes }: { text: string; quotes: string[] }) {
  const rs = ranges(text, quotes), parts: JSX.Element[] = [];
  let at = 0;
  rs.forEach((r) => {
    if (r.start > at) parts.push(<span key={`t${r.start}`}>{text.slice(at, r.start)}</span>);
    parts.push(<mark key={`m${r.start}`}>{text.slice(r.start, r.end)}<sup>{r.n}</sup></mark>);
    at = r.end;
  });
  parts.push(<span key="end">{text.slice(at)}</span>);
  return <p style={{ margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{parts}</p>;
}

export function MockFeedback({ r, onDone, onAgain }: { r: MockResult; onDone: () => void; onAgain?: () => void }) {
  const push = r.kind === "pushback", MAX = maxFor(r.kind);
  const weakest = [...r.scores].sort((a, b) => a.score - b.score)[0];
  const quotes = r.scores.map((s) => s.quote);
  const desktop = useIsDesktop();
  const slots = {
    top: push
      ? <div className="fbtop mockfbtop pushfbtop">{!desktop && <button type="button" className="link backlink" onClick={onDone}>&larr; Practice</button>}<Pill live>{r.transcript.length} of {MAX} replies sent</Pill></div>
      : <div className="fbtop mockfbtop"><button type="button" className="link backlink" onClick={onDone}>&larr; Interview prep</button><Pill live>{kindLabel(r.kind)} &middot; {r.transcript.length} answers</Pill></div>,
    hero: <section className="sheet hero stack" aria-labelledby="mf">
          <h1 id="mf" style={{ fontSize: 26, lineHeight: 1.3 }}>{scoreHeadline(r.scores)}</h1>
          <p className="lead" style={{ whiteSpace: "pre-wrap" }}>{r.feedback}</p></section>,
    answers: <section className="answerfold stack" aria-label={push ? "Your replies" : "Your answers"} style={{ gap: 0 }}>
          <Label>{push ? "Your replies" : "Your answers"}</Label>
          {r.transcript.map((t, i) => <details key={i} open={i === 0 || desktop}><summary><b className="serif">{i + 1}.</b><span className="qtext">{t.q}</span></summary><div className="ans"><Marked text={t.a} quotes={quotes} /></div></details>)}
          <p className="aside" style={{ margin: "10px 0 0", fontSize: 14 }}>The numbered marks show which words earned which score.</p>
        </section>,
    footer: <FeedbackFooter unit={push ? "case" : "mock"} weakest={weakest} onAgain={onAgain ?? onDone} onBack={onDone}
      report={r.grade_id && <ReportLink at={{ grade_id: r.grade_id }} targets={["conversation"]} label="Report a problem with this" />} />,
  };
  if (desktop) return <FeedbackDesktop {...slots} cards={r.scores.map((s, i) => <section className="plate score" key={s.skill} aria-label={s.name}>
          <div className="head"><h3><span style={{ color: "var(--color-green)" }}>{i + 1}</span>&nbsp; {s.name}</h3><span className="big" aria-label={`Score ${s.score} out of 5`}>{s.score}<small> of 5</small></span></div>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</p><q>{s.quote}</q><Bar pct={s.after} />
          <div className="mastery"><span>{s.first ? "First graded answer" : `Mastery ${s.before}%`}</span><span aria-hidden="true">&rarr;</span><b>{s.after}%</b></div>
          {s.score <= WEAK_SCORE && <LessonLink skill={s.skill} />}
        </section>)} />;
  return <FeedbackPhone {...slots} summary={<section className="scoreover" aria-label="Your scores"><Label>Your scores</Label>
          {r.scores.map((s, i) => <details key={s.skill} className="srow"><summary><div className="top"><span className="serif"><Num n={i + 1} /> {s.name}</span><b className="serif" aria-label={`Score ${s.score} out of 5`}>{s.score}<small> of 5</small></b></div><Bar pct={s.after} /></summary>
            <div className="sbody stack" style={{ gap: 8 }}><p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</p><q>{s.quote}</q>
              <div className="mastery"><span>{s.first ? "First graded answer" : `Mastery ${s.before}%`}</span><span aria-hidden="true">&rarr;</span><b>{s.after}%</b></div>{s.score <= WEAK_SCORE && <LessonLink skill={s.skill} />}</div></details>)}
        </section>} />;
}
