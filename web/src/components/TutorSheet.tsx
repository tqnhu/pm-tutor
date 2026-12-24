import { useEffect, useRef, useState } from "react";
import { askTutor, type PracticeKind, type TutorReply } from "../api";
import { discard, syncAll } from "../sync";
import { hasDraft } from "../screens/Practice";
import { hasSavedPushback } from "../screens/Mock";
import { blurb, exerciseName, EXERCISES, keepTurns, MAX_MESSAGES, minutesFor, savedTurns, startSession, type Exercise, type Turn } from "../tutor";
import { Label } from "./ui";

type Props = { onClose: () => void; onPractice: (k: PracticeKind) => void; onInterview: () => void };

const unfinished = (k: Exercise) => (k === "mock" ? false : k === "pushback" ? hasSavedPushback() : hasDraft(k));

export default function TutorSheet({ onClose, onPractice, onInterview }: Props) {
  const [turns, setTurns] = useState<Turn[]>(savedTurns);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [, setSynced] = useState(0); // redraw once work from other devices is in
  const end = useRef<HTMLDivElement>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  useEffect(() => { syncAll().then(() => setSynced((n) => n + 1), () => {}); }, []);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "nearest" }); }, [turns.length, busy, err]);

  const show = (next: Turn[]) => { keepTurns(next); if (live.current) { setTurns(next); setConfirming(false); } };
  const clear = () => { show([]); setErr(""); };
  const used = turns.filter((t) => t.role === "user").length;
  const capped = used >= MAX_MESSAGES;

  const send = async (message: string) => {
    const said = message.trim();
    if (!said || busy) return;
    const next: Turn[] = [...turns, { role: "user", text: said }];
    setBusy(true); setErr(""); setText(""); show(next);
    try {
      const reply = await askTutor(next.map((t) => ({ role: t.role, text: t.text })));
      show([...next, { role: "tutor", ...reply }]);
    } catch (e) {
      show(turns); // not counted: the message goes back in the box
      if (live.current) { setText(said); setErr(e instanceof TypeError ? "The tutor could not answer just now." : (e as Error).message); }
    } finally { if (live.current) setBusy(false); }
  };
  /** A tapped type needs no model. */
  const pick = (kind: Exercise) => { setErr(""); show([...turns, { role: "tutor", action: "suggest", text: "Here you go.", skills: [], items: [{ kind, why: "" }] }]); };
  const start = (kinds: Exercise[]) => {
    startSession(kinds);
    onClose();
    const k = kinds[0];
    if (k === "mock") onInterview(); else onPractice(k);
  };

  const card = (t: TutorReply) => {
    const kinds = t.items.map((i) => i.kind), first = kinds[0];
    const waiting = unfinished(first);
    const total = kinds.reduce((n, k) => n + minutesFor(k), 0);
    return <div className="sheet stack" style={{ gap: 10 }}>
      <Label>{waiting && kinds.length === 1 ? "Already in progress" : `${kinds.length > 1 ? "Today's session" : "Exercise"} · about ${total} min`}</Label>
      {t.items.map((it, i) => <div key={it.kind} className="stack tutoritem" style={{ gap: 2 }}>
        <b className="serif">{kinds.length > 1 ? `${i + 1}. ` : ""}{exerciseName(it.kind)}</b>
        <span className="aside" style={{ margin: 0, fontSize: 14 }}>{unfinished(it.kind) ? "Your draft is saved. You can carry on where you stopped." : it.why || blurb(it.kind)}</span>
      </div>)}
      <button type="button" className="btn" onClick={() => start(kinds)}>{waiting ? "Continue" : kinds.length > 1 ? "Start the first" : "Start"}</button>
      {waiting && (confirming
        ? <div className="stack" role="group" aria-label="Discard the draft" style={{ gap: 8 }}>
            <p style={{ margin: 0, fontSize: 15 }}>Discard your {exerciseName(first).toLowerCase()} draft? You cannot get it back.</p>
            <div className="leaveacts"><button type="button" className="btn2" onClick={() => setConfirming(false)}>Keep it</button>
              <button type="button" className="btn2 danger" onClick={() => { discard(first); start(kinds); }}>Discard and start</button></div>
          </div>
        : <button type="button" className="link" onClick={() => setConfirming(true)}>Discard it and start a new one</button>)}
    </div>;
  };

  return <div className="sheetwrap daywrap" onClick={onClose} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
    <div className="leave daysheet tutorsheet" role="dialog" aria-modal="true" aria-labelledby="tutor-h" onClick={(e) => e.stopPropagation()}>
      <div className="cardhead"><h2 id="tutor-h" className="label green">Ask the tutor</h2><button type="button" className="link" onClick={onClose}>Close</button></div>
      {turns.length === 0 && <>
        <h3 style={{ fontSize: 24, margin: 0 }}>What do you want to practise?</h3>
        <div className="chips" role="group" aria-label="Exercise types">{EXERCISES.map((k) => <button type="button" key={k.id} className="chip" onClick={() => pick(k.id)}>{k.label}</button>)}</div>
      </>}
      <div className="stack" aria-live="polite" style={{ gap: 14 }}>
        {turns.map((t, i) => t.role === "user"
          ? <div key={i} className="note">{t.text}</div>
          : <div key={i} className="stack" style={{ gap: 8 }}>
              <div className="reply">{t.text}</div>
              {t.action === "skills" && t.skills.length > 0 && <div className="sheet stack" style={{ gap: 6 }}><Label>Your weakest skills</Label>
                {t.skills.map((s) => <button type="button" key={s.name} className="tutorskill" onClick={() => pick(s.kind)}><span>{s.name}</span><b>{s.practised ? `${s.mastery}%` : "Not tried"}</b></button>)}
              </div>}
              {t.items.length > 0 && card(t)}
            </div>)}
        {busy && <p className="aside" role="status" style={{ margin: 0 }}>Thinking…</p>}
      </div>
      {err && <>
        <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>
        <p className="aside" style={{ margin: 0, fontSize: 14 }}>Picking a type still works.</p>
        <button type="button" className="btn2" onClick={clear}>Back to the list</button>
      </>}
      {capped
        ? <><p className="aside" style={{ margin: 0 }}>That is {MAX_MESSAGES} messages. Start over, or pick a type.</p><button type="button" className="btn2" onClick={clear}>Start over</button></>
        : <form className="stack" style={{ gap: 10 }} onSubmit={(e) => { e.preventDefault(); void send(text); }}>
            <label htmlFor="tutor-say" className="serif">{turns.length ? "Reply" : "Or say it in your own words"}</label>
            <textarea id="tutor-say" rows={2} maxLength={500} value={text} autoFocus={turns.length > 0} onChange={(e) => setText(e.target.value)} placeholder="e.g. 20 minutes, interview Friday"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }} />
            <button type="submit" className="btn" disabled={!text.trim() || busy}>Send</button>
          </form>}
      {turns.length > 0 && !capped && !err && <button type="button" className="link" onClick={clear}>Start over</button>}
      <div ref={end} />
    </div>
  </div>;
}
