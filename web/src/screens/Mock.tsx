import { useEffect, useRef, useState } from "react";
import { finishMock, LEARNER, mockAnswer, MockKind, MockResult, MOCK_KINDS, startMock } from "../api";
import { Bar, Label, Pill } from "../components/ui";

const MAX = 5;
type Saved = { sid: string; kind: MockKind; role: string; setting: string; turns: { q: string; a: string }[]; pending: string; done: boolean };
const key = () => `pm-tutor.mock.${LEARNER}`;
const read = (): Saved | null => { try { return JSON.parse(localStorage.getItem(key()) || "null"); } catch { return null; } };
const write = (s: Saved | null) => { try { s ? localStorage.setItem(key(), JSON.stringify(s)) : localStorage.removeItem(key()); } catch { /* storage unavailable */ } };
export const hasSavedMock = () => read() !== null;
const kindLabel = (k: MockKind) => MOCK_KINDS.find((x) => x.id === k)?.label ?? k;

export default function Mock({ kind, onExit }: { kind: MockKind; onExit: () => void }) {
  const [s, setS] = useState<Saved | null>(read);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"" | "start" | "send" | "finish">("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<MockResult | null>(null);
  const began = useRef(false);
  const end = useRef<HTMLDivElement>(null);

  const begin = async () => {
    setBusy("start"); setErr("");
    try {
      const m = await startMock(kind);
      const n: Saved = { sid: m.scenario_id, kind: m.public.kind, role: m.public.role, setting: m.public.setting, turns: [], pending: m.public.opening_question, done: false };
      write(n); setS(n);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  useEffect(() => { if (!s && !began.current) { began.current = true; void begin(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [s?.turns.length, busy]);

  const leave = () => { write(null); onExit(); };
  const send = async () => {
    if (!s || !draft.trim()) return;
    setBusy("send"); setErr("");
    try {
      const r = await mockAnswer(s.sid, draft.trim());
      const n: Saved = { ...s, turns: [...s.turns, { q: s.pending, a: draft.trim() }], pending: r.done ? "" : r.interviewer, done: r.done };
      write(n); setS(n); setDraft("");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const finish = async () => {
    if (!s) return;
    setBusy("finish"); setErr("");
    try { setResult(await finishMock(s.sid)); write(null); } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };

  if (result) return <MockFeedback r={result} onDone={leave} />;
  if (!s) return busy === "start" || !err
    ? <><div><h1>Setting up your interview</h1><p className="aside">Writing the first question and checking it is fair. About 20 seconds.</p></div><div className="sheet" aria-busy="true"><Bar pct={35} /></div></>
    : <><h1>Mock interview</h1><p className="err" role="alert">{err}</p><div className="actions"><button className="btn inline" onClick={begin}>Try again</button><button className="btn2" onClick={leave}>Back</button></div></>;

  const n = s.turns.length;
  return <div className="split">
    <div className="main">
      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "center" }}>
        <Label>Interview preparation</Label><Pill>{kindLabel(s.kind)}</Pill><Pill>{s.role}</Pill>
        <Pill live>{s.done ? "All 5 answered" : `Answer ${n + 1} of ${MAX}`}</Pill>
      </div>
      <section className="sheet stack" aria-label="Mock interview" style={{ gap: 18 }}>
        <h1 style={{ fontSize: 28 }}>Mock interview</h1>
        <p className="lead">{s.setting} The interviewer asks {MAX} questions and gives no hints until the end.</p>
        <div className="stack" style={{ gap: 14 }} aria-live="polite">
          {s.turns.map((t, i) => <div key={i} className="stack" style={{ gap: 10 }}>
            <div className="reply"><Label>Interviewer</Label><div>{t.q}</div></div>
            <div className="note"><Label>You</Label><div style={{ whiteSpace: "pre-wrap" }}>{t.a}</div></div></div>)}
          {s.pending && <div className="reply"><Label>Interviewer</Label><div>{s.pending}</div></div>}
          {busy === "send" && <p className="aside" aria-busy="true" style={{ margin: 0 }}>The interviewer is thinking…</p>}
          <div ref={end} />
        </div>
      </section>
      {s.done
        ? <section className="sticker stack" aria-label="Finish"><h2>That was the last question</h2>
            <p className="aside" style={{ margin: 0 }}>Your answers are saved. Grading takes about 20 seconds.</p>
            {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
            <div className="actions"><button className="btn inline" disabled={busy === "finish"} onClick={finish}>{busy === "finish" ? "Grading…" : "Get my feedback"}</button></div></section>
        : <section className="stack" aria-label="Your answer" style={{ gap: 10 }}>
            <Label>Your answer</Label>
            <textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Be specific: what you did, what the numbers were, what happened next." disabled={busy === "send"} />
            {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
            <p className="aside" style={{ margin: 0, fontSize: 14 }}>After answer {MAX} you get feedback on all four interview skills.</p>
            <div className="actions"><button className="btn inline" disabled={!draft.trim() || busy === "send"} onClick={send}>Send answer</button><button className="link" onClick={leave}>Quit this interview</button></div>
          </section>}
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

export function MockFeedback({ r, onDone }: { r: MockResult; onDone: () => void }) {
  const weakest = [...r.scores].sort((a, b) => a.score - b.score)[0];
  const quotes = r.scores.map((s) => s.quote);
  return <>
    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px", alignItems: "center" }}><Label>Interview preparation</Label><Pill>{kindLabel(r.kind)}</Pill><Pill live>{r.transcript.length} of {MAX} answers sent</Pill></div>
    <div className="split">
      <div className="main">
        <section className="sticker hero stack" aria-labelledby="mf"><Label>Your feedback</Label>
          <h1 id="mf" style={{ fontSize: 26, lineHeight: 1.3 }}>Every score is tied to words you wrote.</h1>
          <p className="lead" style={{ whiteSpace: "pre-wrap" }}>{r.feedback}</p>
          <p className="aside" style={{ margin: 0, fontSize: 15 }}>The numbered marks show which words earned which score.</p></section>
        <section className="sheet stack" aria-label="Your answers" style={{ gap: 18 }}>
          <h2>Your answers</h2>
          {r.transcript.map((t, i) => <div key={i} className="stack" style={{ gap: 6 }}><Label>Answer {i + 1}: {t.q}</Label><Marked text={t.a} quotes={quotes} /></div>)}
        </section>
      </div>
      <div className="side" style={{ gap: 18 }}>
        {r.scores.map((s, i) => <section className="plate score" key={s.skill} aria-label={s.name}>
          <div className="head"><h3><span style={{ color: "var(--color-green)" }}>{i + 1}</span>&nbsp; {s.name}</h3><span className="big" aria-label={`Score ${s.score} out of 5`}>{s.score}<small> of 5</small></span></div>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</p><q>{s.quote}</q><Bar pct={s.after} />
          <div className="mastery"><span>Mastery {s.before}%</span><span aria-hidden="true">&rarr;</span><b>{s.after}%</b><span style={{ flex: 1 }} /><span className="aside" style={{ margin: 0, fontSize: 14 }}>Next review in {s.next_review_in_days} day{s.next_review_in_days === 1 ? "" : "s"}</span></div>
        </section>)}
        <section className="sheet stack" aria-label="Next step"><Label>Next step</Label>
          <div className="serif" style={{ fontSize: 20 }}>{weakest.name} is your weakest skill in this round.</div>
          <div className="actions"><button className="btn inline" onClick={onDone}>Back to interview prep</button></div></section>
      </div>
    </div>
  </>;
}
