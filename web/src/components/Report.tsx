import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getReported, Reported, ReportRef, ReportTarget, sendReport } from "../api";

const MAX_NOTE = 500;
type Reason = [code: string, label: string];
const OTHER: Reason = ["other", "Something else"];
const REASONS: Record<ReportTarget, Reason[]> = {
  case: [["contradiction", "Facts or numbers contradict"], ["unsolvable", "Can’t be solved from what’s given"], ["gives_away", "Gives the answer away"],
    ["offensive", "Offensive or inappropriate"], ["repeat", "I’ve had this one before"], OTHER],
  feedback: [["too_low", "Score too low for what I wrote"], ["too_high", "Score too high"], ["misreads", "It misreads my answer"], ["vague", "Too vague to help"], OTHER],
  model_answer: [["weak", "Weak or generic"], ["contradicts", "Contradicts the case"], ["wrong_differences", "The differences listed are wrong"], OTHER],
  conversation: [["bad_question", "A question made no sense"], ["offensive", "Offensive or inappropriate"], ["unfair", "Score or feedback is unfair"], OTHER],
};
const ANSWER_KEY: Reason = ["answer_key", "The answer key is wrong"]; // the key is only seen once graded
const TITLES: Record<ReportTarget, string> = { case: "Report this case", feedback: "Report a problem", model_answer: "Report this model answer", conversation: "Report a problem" };
const TARGET_NAMES: Partial<Record<ReportTarget, string>> = { feedback: "Scores or feedback", case: "The case itself" };
const COPIES: Record<ReportTarget, string> = { case: "the case and its answer key", feedback: "the case, scores and feedback", model_answer: "the case and the model answer", conversation: "the questions, scores and feedback" };
const graded = (t: ReportTarget) => t === "feedback" || t === "conversation";

const Flag = () => <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 15V2m0 1h9l-2 3.5L12 10H3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;

type Props = {
  at: ReportRef; targets: ReportTarget[]; label: string;
  /** The case was written from the learner's job ad, so the copy sent may mention it. */
  forJob?: boolean;
  /** Offered after a case report while the case is still being worked on. */
  onAnother?: () => void;
};

/** A quiet link that opens the report form. It knows what was already reported, from any device. */
export default function ReportLink(props: Props) {
  const { at, label } = props;
  const [done, setDone] = useState<Reported>({});
  const [open, setOpen] = useState(false);
  const link = useRef<HTMLButtonElement>(null);
  const key = `${at.scenario_id ?? ""}|${at.grade_id ?? ""}`;
  useEffect(() => {
    let live = true;
    setDone({}); setOpen(false);
    getReported(at).then((r) => { if (live) setDone(r); }, () => {}); // unknown is shown as not reported
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = props.targets.every((t) => done[t]);
  const close = () => { setOpen(false); link.current?.focus(); };
  return <>
    <button ref={link} type="button" className="reportlink" onClick={() => setOpen(true)}><Flag />{all ? "Reported · see what you sent" : label}</button>
    {open && createPortal(<Sheet {...props} done={done} onSent={(t, r) => setDone((d) => ({ ...d, [t]: r }))} close={close} />, document.body)}
  </>;
}

function Sheet({ at, targets, forJob, onAnother, done, onSent, close }: Props & { done: Reported; onSent: (t: ReportTarget, r: NonNullable<Reported[ReportTarget]>) => void; close: () => void }) {
  const [target, setTarget] = useState<ReportTarget>(targets[0]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [include, setInclude] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.focus(); }, []);
  const reasons = target === "case" && at.grade_id ? [ANSWER_KEY, ...REASONS.case] : REASONS[target];
  const sent = done[target];
  const needNote = reason === "other";
  const cannot = !reason || busy || (needNote && !note.trim());
  const send = async () => {
    setBusy(true); setErr("");
    try {
      const r = await sendReport({ ...at, target, reason, note: note.trim(), include_answer: include });
      onSent(target, r);
    } catch (e) {
      const status = (e as { status?: number }).status;
      setErr(status ? (e as Error).message : "Could not send. What you wrote is still here. Try again.");
    } finally { setBusy(false); }
  };
  const pick = (t: ReportTarget) => { setTarget(t); setReason(""); setErr(""); };
  const sentLabel = sent && ([ANSWER_KEY, ...REASONS[target]].find(([c]) => c === sent.reason)?.[1] ?? sent.reason);
  return <div className="sheetwrap reportwrap" onClick={close}>
    <div className="reportsheet" role="dialog" aria-modal="true" aria-labelledby="rp-title" tabIndex={-1} ref={box}
      onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") close(); }}>
      <h2 id="rp-title">{sent ? "Thanks. It is saved." : TITLES[target]}</h2>
      {targets.length > 1 && <div className="seg" role="group" aria-label="What is wrong">
        {targets.map((t) => <button type="button" key={t} aria-pressed={t === target} onClick={() => pick(t)}>{TARGET_NAMES[t]}</button>)}
      </div>}
      {sent ? <>
        <p role="status" className="reportsent">{sent.pulled ? "This case won’t be given to anyone else until it has been checked." : "It will be read. Nothing else changes."} You sent: {sentLabel}{sent.note ? ` (${sent.note})` : ""}.</p>
        {onAnother && target === "case"
          ? <><button type="button" className="btn" onClick={() => { close(); onAnother(); }}>Get another case</button>
            <button type="button" className="btn2" onClick={close}>Keep working on this one</button>
            <p className="note2">Another case drops this draft. No score, no change to mastery.</p></>
          : <button type="button" className="btn" onClick={close}>Close</button>}
      </> : <>
        <div className="chips" role="group" aria-label="Reason">
          {reasons.map(([code, text]) => <button type="button" key={code} className="chip" aria-pressed={reason === code} onClick={() => { setReason(code); setErr(""); }}>{text}</button>)}
        </div>
        <label className="field"><span className="label">{needNote ? "Say what is wrong" : "Anything to add (optional)"}</span>
          <textarea rows={3} maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What did you notice?" />
        </label>
        {graded(target) && <label className="reportcheck"><input type="checkbox" checked={include} onChange={(e) => setInclude(e.target.checked)} />Include my answer, so the score can be checked</label>}
        <p className="note2">The maker of PM Tutor gets a copy of {COPIES[target]}{graded(target) && include ? ", and your answer" : ""}, without your name or email.
          {forJob && " This case was written from your job ad, so it may mention it."}{graded(target) && " Your score and mastery do not change."}</p>
        {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
        <div className="reportacts">
          <button type="button" className="btn2" onClick={close}>Cancel</button>
          <button type="button" className="btn" disabled={cannot} onClick={send}>{busy ? "Sending…" : "Send report"}</button>
        </div>
      </>}
    </div>
  </div>;
}
