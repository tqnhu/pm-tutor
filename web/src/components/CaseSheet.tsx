import { ReactNode, useState } from "react";
import { counts, duration, figureParts, shares, versus, type Block, type Share } from "../caseText";

/** A pen-line person on a butter circle. */
export const Person = () => <svg className="person" viewBox="0 0 64 64" aria-hidden="true">
  <circle cx="34" cy="34" r="26" fill="var(--color-butter)" />
  <g fill="none" stroke="var(--color-ink)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><circle cx="32" cy="19" r="10" /><path d="M14 56c1-15 8-22 18-22s17 7 18 22M28 18h.5M36 18h.5M28 23c2 2 6 2 8 0" /></g>
</svg>;

export type BarRow = { label: string; value: number; shown: string };
/** Bars on one scale. Neutral on purpose: no colour says which figure is good. */
export const Bars = ({ title, rows, max }: { title?: string; rows: BarRow[]; max: number }) => <div className="compare" role={title ? "group" : undefined} aria-label={title}>
  {title && <span className="label">{title}</span>}
  {rows.map((r, i) => <div className="barrow" key={i}>
    {r.label && <span className="barname">{r.label}</span>}
    <span className="bartrack" aria-hidden="true"><i style={{ width: `${Math.min(100, (r.value / max) * 100)}%` }} /></span>
    <b>{r.shown}</b>
  </div>)}
</div>;

/** One block for each day, week or month, out of `of` so that items can be compared. */
export const Blocks = ({ value, unit, of = value }: { value: number; unit: string; of?: number }) => <span className="blocks" aria-hidden="true">
  {Array.from({ length: of }, (_, i) => <i key={i} className={i < value ? "on" : undefined} />)}<span>{value} {unit}{value === 1 ? "" : "s"}</span>
</span>;

const pct = (rows: Share[]): BarRow[] => rows.map((s) => ({ label: s.label, value: s.pct, shown: `${s.pct}%` }));
/** What one sentence states, drawn under it. Null when it states nothing that can be drawn. */
function drawing(sentence: string): ReactNode {
  const pair = versus(sentence), single = shares(sentence).map((s) => ({ ...s, label: "" })), time = duration(sentence), many = counts(sentence);
  if (!pair.length && !single.length && !time && !many.length) return null;
  return <div className="drawing">
    {pair.length > 0 && <Bars rows={pct(pair)} max={Math.max(...pair.map((p) => p.pct)) * 1.15} />}
    {single.length > 0 && <Bars rows={pct(single)} max={100} />}
    {time && <Blocks {...time} />}
    {many.map((c, i) => <span className={c.person ? "crowd" : "dots"} aria-hidden="true" key={i}>
      {Array.from({ length: c.value }, (_, j) => (c.person ? <Person key={j} /> : <i key={j} />))}<span>{c.value} {c.what}</span>
    </span>)}
  </div>;
}

export const marked = (text: string): ReactNode => figureParts(text).map((p, i) => (i % 2 ? <b className="fig" key={i}>{p}</b> : p));

/** A line of the case. `who` overrides the actor read from the sentence. */
export type Line = Block;

type Props = {
  title?: ReactNode;
  /** The case's own sentences, in order. */
  text: Line[];
  /** What belongs inside the case besides sentences: the items to pick, a results table. */
  children?: (drawn: boolean) => ReactNode;
  question: ReactNode; steps: string[];
};
/** A case as its own words, with the people and figures drawn on it, then what is expected of the learner. */
export default function CaseSheet({ title, text, children, question, steps }: Props) {
  const [drawn, setDrawn] = useState(true);
  return <div className="casesheet">
    <div className="casehead">{title}<button type="button" className="btn2" aria-pressed={!drawn} onClick={() => setDrawn((d) => !d)}>{drawn ? "Hide the drawings" : "Show the drawings"}</button></div>
    <section className={"casetext" + (drawn ? "" : " plain")} aria-label="The case">
      {text.map((l, i) => drawn
        ? <div className="line" key={i}>
            {l.who && <div className="whom"><Person /><b>{l.who}</b></div>}
            <div className="said"><p>{marked(l.text)}</p>{drawing(l.text)}</div>
          </div>
        : <p key={i}>{l.text}</p>)}
      {children?.(drawn)}
    </section>
    <section className="turn" aria-label="Your task">
      <div className="ask"><Person /><p>{question}</p></div>
      <ol className="steps">{steps.map((s, i) => <li key={s}><i aria-hidden="true">{i + 1}</i>{s}</li>)}</ol>
    </section>
  </div>;
}
