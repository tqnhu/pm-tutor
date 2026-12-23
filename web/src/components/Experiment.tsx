import type { Case, ExpKey, ExpMetric, ExpRow } from "../api";
import useIsDesktop from "../layout/useIsDesktop";
import { Label } from "./ui";

export const DECISIONS = [{ id: "ship", label: "Ship it" }, { id: "stop", label: "Do not ship" }, { id: "unsure", label: "Cannot tell yet" }] as const;
export const decisionLabel = (id?: string) => DECISIONS.find((d) => d.id === id)?.label ?? "";

const num = (n: number) => n.toLocaleString("en-US");
/** +3.1, −0.4 or 0.0, with a real minus sign. */
export const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "\u2212" : ""}${Math.abs(v).toFixed(1)}`;
const range = (r: ExpRow) => `${signed(r.low)} to ${signed(r.high)}`;
const points = (v: number) => `${v} point${v === 1 ? "" : "s"}`;
const NOTE: Record<ExpMetric["role"], string> = { main: "main metric", must_not_fall: "must not fall", must_not_rise: "must not rise" };
export const limitText = (m: ExpMetric) => m.role === "main" ? `+${points(m.limit)} or more` : `may ${m.role === "must_not_fall" ? "fall" : "rise"} ${points(m.limit)} at most`;

type Row = ExpRow & { note: string };
/** Neutral on purpose: no colour or mark says which rows are good, because reading that is the exercise. */
function Table({ rows, first, groups, label }: { rows: Row[]; first: string; groups?: number[]; label: string }) {
  const wide = useIsDesktop();
  return <table className={`exptable${wide ? " wide" : ""}`} aria-label={label}>
    <thead><tr><th scope="col">{first}</th>
      {["Old", "New"].map((h, i) => <th scope="col" key={h}>{h}{groups && <small>{num(groups[i])}</small>}</th>)}
      <th scope="col">Difference{!wide && <small>likely range</small>}</th>{wide && <th scope="col">Likely range</th>}</tr></thead>
    <tbody>{rows.map((r) => <tr key={r.name}><th scope="row">{r.name}<small>{r.note}</small></th>
      <td>{r.old.toFixed(1)}%</td><td>{r.new.toFixed(1)}%</td>
      <td><b>{signed(r.diff)}</b>{!wide && <small>{range(r)}</small>}</td>{wide && <td>{range(r)}</td>}</tr>)}</tbody>
  </table>;
}

/** The results a learner reads: what was agreed first, then the numbers. */
export function ExperimentData({ pub }: { pub: Case["public"] }) {
  const { metrics = [], groups = [], people = "people", split } = pub;
  return <>
    <div className="expplan"><Label>Agreed before the test</Label><dl>
      {metrics.map((m) => <div key={m.role}><dt>{m.role === "main" ? "Worth shipping at" : m.name}</dt><dd>{limitText(m)}</dd></div>)}
      <div><dt>Planned size</dt><dd>{num(pub.planned ?? 0)} {people} per group</dd></div>
      <div><dt>Planned length</dt><dd>{pub.days} days</dd></div>
    </dl></div>
    <div className="stack" style={{ gap: 8 }}>
      <Label>What came back after {pub.ran} days</Label>
      <Table label="Results" first="Metric" groups={groups} rows={metrics.map((m) => ({ ...m, note: NOTE[m.role] }))} />
      <p className="expnote">The number under Old and New is how many {people} were in each group. Differences are in percentage points. The likely range is where the true difference probably sits (95% confidence).</p>
    </div>
    {split && <div className="stack" style={{ gap: 8 }}>
      <h2 style={{ fontSize: 20 }}>{metrics[0]?.name}, by device</h2>
      <p className="expnote">Looked up after the test ended.</p>
      <Table label="Results by device" first="Device" rows={split.map((s) => ({ ...s, note: `${num(s.groups[0])} and ${num(s.groups[1])} ${people}` }))} />
    </div>}
  </>;
}

export function DecisionPicker({ value, onPick }: { value?: string; onPick: (id: string) => void }) {
  return <div className="decide" role="group" aria-label="Your decision">
      {DECISIONS.map((d) => <button type="button" key={d.id} aria-pressed={value === d.id} onClick={() => onPick(d.id)}>{d.label}</button>)}
    </div>;
}

/** The answer key: the right decision, then each likely range drawn against its agreed limit. */
export function ExperimentKey({ k, metrics }: { k: ExpKey; metrics: ExpMetric[] }) {
  const line = (m: ExpMetric) => (m.role === "must_not_fall" ? -m.limit : m.limit);
  const ends = metrics.flatMap((m) => [m.low, m.high, line(m), 0]);
  const lo = Math.min(...ends), span = Math.max(...ends) - lo || 1;
  const at = (v: number) => 3 + ((v - lo) / span) * 94;
  return <>
    <div className="serif" style={{ fontSize: 20 }}><b>{decisionLabel(k.decision)}</b></div>
    <p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{k.why}</p>
    <p className="expnote">Each bar is a likely range. The thin line is no change. The dashed line is what was agreed before the test.</p>
    {metrics.map((m) => {
      const n = k.notes?.find((x) => x.metric === m.name);
      return <div key={m.name} className={`exprange${n?.decides ? " decides" : ""}`}>
        <div className="exphead"><b className="serif">{m.name}</b><b>{signed(m.diff)}</b></div>
        <div className="expbar" role="img" aria-label={`Likely range ${range(m)} points. Agreed: ${limitText(m)}.`}>
          <i className="axis" /><i className="zero" style={{ left: `${at(0)}%` }} />
          <i className="span" style={{ left: `${at(m.low)}%`, width: `${at(m.high) - at(m.low)}%` }} />
          <i className="limit" style={{ left: `${at(line(m))}%` }} />
        </div>
        <p className="expnote">{range(m)} &middot; agreed: {limitText(m)}</p>
        {n && <p style={{ margin: 0, fontSize: 14 }}>{n.decides && <b>This decided it. </b>}{n.text}</p>}
      </div>;
    })}
  </>;
}
