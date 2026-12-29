import { ReactNode, useState } from "react";
import { blocks, shares, versus, type Share } from "../caseText";

/** A pen-line person on a butter circle. */
export const Person = ({ size = 56 }: { size?: number }) => <svg className="person" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
  <circle cx="34" cy="34" r="26" fill="var(--color-butter)" />
  <g fill="none" stroke="var(--color-ink)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="32" cy="19" r="10" /><path d="M14 56c1-15 8-22 18-22s17 7 18 22M28 18h.5M36 18h.5M28 23c2 2 6 2 8 0" /></g>
</svg>;

export const Who = ({ name, children }: { name: string; children: ReactNode }) => <div className="owner">
  <div className="ownerhead"><Person /><b className="nametag">{name}</b></div>
  {children}
</div>;

/** Sentences as they are written, each actor's own sentence beside a drawing. */
export const Story = ({ text }: { text?: string }) => <>{blocks(text).map((b, i) => b.who
  ? <Who name={b.who} key={i}><p>{b.text}</p></Who>
  : <p className="storyline" key={i}>{b.text}</p>)}</>;

export type BarRow = { label: string; value: number; shown: string };
/** Bars on one scale. Neutral on purpose: no colour says which figure is good. */
export const Bars = ({ title, rows, max }: { title: string; rows: BarRow[]; max: number }) => <div className="compare" role="group" aria-label={title}>
  <span className="label">{title}</span>
  {rows.map((r, i) => <div className="barrow" key={i}>
    {r.label && <span className="barname">{r.label}</span>}
    <span className="bartrack" aria-hidden="true"><i style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} /></span>
    <b>{r.shown}</b>
  </div>)}
</div>;

const pct = (rows: Share[]): BarRow[] => rows.map((s) => ({ label: s.label, value: s.pct, shown: `${s.pct}%` }));
/** Whatever percentages the context states, drawn: pairs side by side, single ones as a share of 100. */
export function Figures({ text }: { text: string }) {
  const pair = versus(text), single = shares(text);
  return <>
    {pair.length > 0 && <Bars title="Side by side" rows={pct(pair)} max={Math.max(...pair.map((p) => p.pct)) * 1.15} />}
    {single.length > 0 && <Bars title="Out of 100%" rows={pct(single)} max={100} />}
  </>;
}

type Props = {
  title?: ReactNode; context: ReactNode; question: ReactNode; steps: string[];
  /** A sentence that says what the learner's role is, when the case has one. */
  where?: string;
  /** The case's own wording, unarranged. */
  text: (string | undefined)[];
};
/** A case as three panels: where you are, the context and what is expected of you. */
export default function CaseStrip({ title, context, question, steps, where, text }: Props) {
  const [plain, setPlain] = useState(true);
  return <div className="casestrip">
    <div className="striphead">{title}<button type="button" className="btn2" aria-expanded={plain} onClick={() => setPlain((p) => !p)}>{plain ? "Hide the text" : "Read as text"}</button></div>
    {plain && <div className="plaintext">{text.filter(Boolean).map((t, i) => <p key={i}>{t}</p>)}</div>}
    <div className="panels">
      <section className="panel you" aria-label="Where you are">
        <span className="label">1 &middot; Where you are</span>
        <div className="youmark"><Person size={84} /><b className="nametag">PM</b></div>
        {where && <p className="aside">{where}</p>}
      </section>
      <section className="panel context" aria-label="The context">
        <span className="label">2 &middot; The context</span>
        {context}
      </section>
      <section className="panel expected" aria-label="Your expected actions">
        <span className="label">3 &middot; Your expected actions</span>
        <div className="youmark" aria-hidden="true"><span className="asking"><Person size={72} /><b>?</b></span></div>
        <p className="question">{question}</p>
        <ol className="steps">{steps.map((s, i) => <li key={s}><i aria-hidden="true">{i + 1}</i>{s}</li>)}</ol>
      </section>
    </div>
  </div>;
}
