import { useState } from "react";
import { JOB_AREAS, JobBrief, readJobAd, Skill } from "../api";
import { Bar, Label } from "./ui";

export const AD_MIN = 200, AD_MAX = 8000;

/** The saved summary of the ad, or the invitation to paste one. */
export function JobCard({ job, skills, onPaste, onRemove }: { job: JobBrief | null; skills: Skill[]; onPaste: () => void; onRemove: () => void }) {
  if (!job) return <section className="sheet stack goalcard" aria-labelledby="ja">
    <Label>Job ad</Label>
    <h2 id="ja" style={{ fontSize: 22, margin: 0 }}>Aim your practice at the job</h2>
    <p style={{ margin: 0 }}>Paste the ad. Your plan and mock interviews target the skills it asks for.</p>
    <div><button className="btn2" onClick={onPaste}>Paste a job ad</button></div>
  </section>;
  /** "Metrics · 30%", the average of the measured skills in that area. */
  const chip = (id: string) => {
    const seen = skills.filter((s) => s.id.startsWith(`${id}.`) && s.evidence > 0);
    return `${JOB_AREAS[id].name} · ${seen.length ? `${Math.round(seen.reduce((t, s) => t + s.mastery, 0) / seen.length)}%` : "not measured"}`;
  };
  return <section className="sheet stack goalcard" aria-labelledby="ja">
    <Label>Job ad</Label>
    <h2 id="ja" style={{ fontSize: 22, margin: 0 }}>{job.title || "Your job ad"}</h2>
    <ul className="jobchips" aria-label="Skills the ad asks for">{job.areas.map((a) => <li key={a.id} className="pill live">{chip(a.id)}</li>)}</ul>
    {job.topics.length > 0 && <p className="aside" style={{ margin: 0 }}>Mocks, and the cases you ask for, are written around {job.topics.join(", ")}.</p>}
    <div className="joblinks"><button className="link" onClick={onPaste}>Replace ad</button><button className="link" onClick={onRemove}>Remove</button></div>
  </section>;
}

/** Paste, read, check. Nothing is saved until the learner accepts what was found. */
export default function JobAdFlow({ accept, onAccept, onClose }: { accept: string; onAccept: (job: JobBrief, level: string) => Promise<void>; onClose: () => void }) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ job: JobBrief; level: string } | null>(null);
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState<"" | "read" | "save">("");
  const [err, setErr] = useState("");
  const [limited, setLimited] = useState(false);
  const length = text.trim().length;
  const read = async () => {
    setBusy("read"); setErr("");
    try { setFound(await readJobAd(text.trim())); setOff([]); }
    catch (e) { setErr((e as Error).message); setLimited((e as { status?: number }).status === 429); }
    finally { setBusy(""); }
  };
  if (busy === "read") return <section className="sheet stack jobflow" role="status">
    <h1 style={{ fontSize: 26, margin: 0 }}>Reading the ad…</h1>
    <p className="aside" style={{ margin: 0 }}>Usually a few seconds. Nothing changes until you save.</p>
    <Bar pct={35} />
  </section>;
  if (!found) return <section className="stack jobflow" aria-labelledby="jp">
    <button type="button" className="link backlink" onClick={onClose}>&larr; Interview prep</button>
    <h1 id="jp">Paste the job ad</h1>
    <p style={{ margin: 0 }}>Duties and requirements are enough. We keep the skills and topics we find, not the ad itself.</p>
    <label className="serif" htmlFor="adtext" style={{ fontSize: 17 }}>Job ad text</label>
    <textarea id="adtext" rows={12} value={text} onChange={(e) => setText(e.target.value)} />
    <p className="aside" style={{ margin: 0, fontSize: 14 }}>
      {length > AD_MAX ? `Too long: ${length.toLocaleString("en-GB")} of ${AD_MAX.toLocaleString("en-GB")} characters.`
        : length > 0 && length < AD_MIN ? `Paste a bit more: at least ${AD_MIN} characters.`
          : "The text is sent to the AI model. Leave out anything private."}</p>
    {err && <p className="err" role="alert">{err}</p>}
    <button className="btn" disabled={limited || length < AD_MIN || length > AD_MAX} onClick={() => void read()}>{err && !limited ? "Try again" : "Read the ad"}</button>
  </section>;
  const areas = found.job.areas.filter((a) => !off.includes(a.id));
  const save = async () => {
    setBusy("save"); setErr("");
    try { await onAccept({ ...found.job, areas }, found.level); }
    catch (e) { setErr((e as Error).message); setBusy(""); }
  };
  return <section className="stack jobflow" aria-labelledby="jr">
    <button type="button" className="link backlink" onClick={() => setFound(null)}>&larr; Change the text</button>
    <h1 id="jr">What the ad asks for</h1>
    <p className="aside" style={{ margin: 0 }}>Untick anything that is wrong. Each one shows the words it came from.</p>
    <div className="stack" style={{ gap: 10 }}>
      {found.job.areas.map((a) => <label key={a.id} className="jobarea">
        <input type="checkbox" checked={!off.includes(a.id)} onChange={() => setOff((o) => (o.includes(a.id) ? o.filter((x) => x !== a.id) : [...o, a.id]))} />
        <span><b className="serif">{JOB_AREAS[a.id].name}</b><span className="aside">“{a.quote}”</span></span>
      </label>)}
    </div>
    {found.job.topics.length > 0 && <section className="sheet stack">
      <Label>Topics for your mocks</Label>
      <ul className="jobchips">{found.job.topics.map((t) => <li key={t} className="pill live">{t}</li>)}</ul>
      <p className="aside" style={{ margin: 0, fontSize: 14 }}>Companies stay invented. The real company is never named.</p>
    </section>}
    {err && <p className="err" role="alert">{err}</p>}
    <div className="actions"><button className="btn2" onClick={onClose}>Cancel</button>
      <button className="btn inline" disabled={!areas.length || busy === "save"} onClick={() => void save()}>{accept}</button></div>
  </section>;
}
