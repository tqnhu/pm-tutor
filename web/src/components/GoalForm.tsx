import { useState } from "react";
import { Goal, putGoal } from "../api";

const LEVELS = ["Associate", "Product manager", "Senior", "Group"];

/** Role, level and interview date. Used after sign-up and from Interview prep. */
export default function GoalForm({ initial, onSaved, onSkip, skipLabel = "Skip, I\u2019ll set it later" }: { initial?: Goal | null; onSaved: () => void; onSkip?: () => void; skipLabel?: string }) {
  const [level, setLevel] = useState(initial?.level || "Product manager");
  const [role, setRole] = useState(initial?.role || "");
  const [date, setDate] = useState(initial?.interview_date || "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr("");
    try { await putGoal({ role, level, interview_date: date }); onSaved(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <form className="stack" style={{ gap: 18 }} onSubmit={(e) => { e.preventDefault(); void save(); }}>
    <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
      <legend className="label" style={{ padding: 0, marginBottom: 8 }}>Level</legend>
      <div className="chips">{LEVELS.map((l) => <button type="button" key={l} className="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>{l}</button>)}</div>
    </fieldset>
    <div className="field"><label className="label" htmlFor="role">Role</label>
      <input id="role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Senior PM, B2B SaaS" maxLength={80} /></div>
    <div className="field"><label className="label" htmlFor="idate">Interview date (optional)</label>
      <input id="idate" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
    {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
    <div className="actions"><button className="btn inline" type="submit" disabled={busy || !role.trim()}>Save goal</button>
      {onSkip && <button type="button" className="link" onClick={onSkip}>{skipLabel}</button>}</div>
  </form>;
}
