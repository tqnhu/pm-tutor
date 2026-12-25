import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { DEFAULT_DAYS, Goal, JobBrief, putGoal } from "../api";
import { sessionsBetween } from "../lib";

const LEVELS = ["Associate", "Product manager", "Senior", "Group"];
const STYLES = ["Big tech", "Startup", "B2B enterprise", "Consumer"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MINUTES = [10, 20, 30];

const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) =>
  <section className="gsec"><span className="label">{title}</span>{children}{hint && <span className="ghint">{hint}</span>}</section>;

/** Interview or general skills, role and level, company style, date, practice days and minutes a day. Used after sign-up and from Interview prep. */
export type GoalFormHandle = { flush: () => Promise<void>; discard: () => void };
/** With `auto`, there are no buttons: changes are stored when the person leaves (flush, or the form closing). */
const GoalForm = forwardRef<GoalFormHandle, { initial?: Goal | null; onSaved: () => void; onSkip?: () => void; skipLabel?: string; auto?: boolean; job?: JobBrief }>(function GoalForm({ initial, onSaved, onSkip, skipLabel = "Skip for now", auto = false, job }, ref) {
  const [focus, setFocus] = useState<"interview" | "general">(initial?.focus ?? "interview");
  const [level, setLevel] = useState(initial?.level || "Product manager");
  const [role, setRole] = useState(initial?.role === "General skills" ? "" : initial?.role || "");
  const [style, setStyle] = useState(initial?.company_style || "");
  const [date, setDate] = useState(initial?.interview_date || "");
  const [days, setDays] = useState<number[]>(initial?.days ?? DEFAULT_DAYS);
  const [minutes, setMinutes] = useState(initial?.minutes ?? 20);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const interview = focus === "interview";
  const toggleDay = (i: number) => setDays((d) => (d.includes(i) ? (d.length > 1 ? d.filter((x) => x !== i) : d) : [...d, i].sort()));
  const save = async () => {
    setBusy(true); setErr("");
    try { await putGoal(payload()); onSaved(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const payload = () => ({ role: interview ? role : "", level: interview ? level : "", company_style: interview ? style : "", interview_date: interview ? date : "", focus, days, minutes, ...(job ? { job } : {}) });
  const stored = useRef(JSON.stringify(payload()));
  const latest = useRef(payload); latest.current = payload;
  const flush = async () => {
    const body = latest.current(), key = JSON.stringify(body);
    if (!auto || key === stored.current || !(body.focus !== "interview" || body.role.trim())) return;
    stored.current = key;
    try { await putGoal(body); } catch { stored.current = ""; }
  };
  useImperativeHandle(ref, () => ({ flush, discard: () => { stored.current = JSON.stringify(latest.current()); } }));
  const flushRef = useRef(flush); flushRef.current = flush;
  useEffect(() => () => { void flushRef.current(); }, []);
  const sessions = interview && date ? sessionsBetween(date, days) : null;
  return <form className="stack goalform" style={{ gap: 0 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <Section title="Preparing for">
      <div className="seg" role="group" aria-label="Preparing for">
        {([["interview", "An interview"], ["general", "General skills"]] as const).map(([k, l]) =>
          <button type="button" key={k} aria-pressed={focus === k} onClick={() => setFocus(k)}>{l}</button>)}
      </div>
    </Section>
    {interview && <>
      <Section title="Role and level">
        <div className="field"><label className="sr" htmlFor="role">Role</label>
          <input id="role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Role, for example Senior PM, B2B SaaS" maxLength={80} /></div>
        <fieldset className="chips" style={{ border: 0, padding: 0, margin: 0 }}><legend className="sr">Level</legend>
          {LEVELS.map((l) => <button type="button" key={l} className="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}</fieldset>
      </Section>
      <Section title="Company style" hint="Optional. Mock interviews are written for this kind of company.">
        <div className="chips" role="group" aria-label="Company style">
          {["", ...STYLES, ...(style && !STYLES.includes(style) ? [style] : [])].map((s) => <button type="button" key={s} className="chip" aria-pressed={style === s} onClick={() => setStyle(s)}>{s || "Any"}</button>)}
        </div>
      </Section>
      <Section title="Interview date">
        <div className="field"><label className="sr" htmlFor="idate">Interview date (optional)</label>
          <input id="idate" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </Section>
    </>}
    <Section title="Days you can practise">
      <div className="daysrow" role="group" aria-label="Days you can practise">
        {DAYS.map((d, i) => <button type="button" key={d} className="dayb" aria-label={d} aria-pressed={days.includes(i)} onClick={() => toggleDay(i)}>{d[0]}</button>)}
      </div>
    </Section>
    <Section title="Minutes a day">
      <div className="seg" role="group" aria-label="Minutes a day">
        {MINUTES.map((m) => <button type="button" key={m} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{m}</button>)}
      </div>
    </Section>
    {err && <p className="err" role="alert" style={{ margin: "8px 0 0" }}>{err}</p>}
    {auto ? <p className="aside autosum" style={{ margin: "14px 0 0" }}>{sessions !== null ? `About ${sessions} session${sessions === 1 ? "" : "s"}, ` : ""}{days.length} day{days.length === 1 ? "" : "s"} a week, {minutes} min. Changes are saved when you leave this page.</p> : <div className="savebar">
      <div className="savesum"><b className="serif">{sessions !== null ? `About ${sessions} session${sessions === 1 ? "" : "s"}` : "Your plan"}</b>
        <span>{days.length} day{days.length === 1 ? "" : "s"} a week, {minutes} min</span></div>
      <div className="actions saveacts">{onSkip && <button type="button" className="btn2" onClick={onSkip}>{skipLabel}</button>}
        <button className="btn inline" type="submit" disabled={busy || (interview && !role.trim())}>Save goal</button></div>
    </div>}
  </form>;
});
export default GoalForm;
