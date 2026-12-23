import { HistoryItem } from "../api";
import { Label } from "./ui";

const TYPES = [["prioritization", "Prioritization"], ["interview", "Customer interview"], ["strategy", "Strategy"], ["prd", "Write a PRD"],
  ["critique", "Spot the flaw"], ["metrics", "Metrics and success"], ["experiment", "Read an experiment"], ["pushback", "Stakeholder pushback"], ["mock_interview", "Mock interview"]];
const order = (t: string) => TYPES.findIndex(([id]) => id === t);
const WEEK = 7 * 86400000;
const pos = (v: number) => `${((v - 1) / 4) * 100}%`;

type Row = { id: string; type: string; name: string; scores: { at: number; score: number }[] };

/** For each skill practised in the last 7 days: its latest score, and its latest score from before then. Retake attempts count; revised answers do not. */
export function summarise(items: HistoryItem[], now: number) {
  const rows = new Map<string, Row>();
  for (const h of items) {
    const tries = h.attempts?.length ? h.attempts.filter((a) => !a.revision) : [{ at: h.at, scores: Object.fromEntries(h.scores.map((s) => [s.skill, s.score])) }];
    for (const s of h.scores) {
      const row = rows.get(s.skill) ?? { id: s.skill, type: h.type, name: s.name, scores: [] };
      for (const t of tries) if (t.at && t.scores[s.skill] !== undefined) row.scores.push({ at: +new Date(t.at), score: t.scores[s.skill] });
      rows.set(s.skill, row);
    }
  }
  return [...rows.values()].map((r) => {
    const sorted = [...r.scores].sort((a, b) => b.at - a.at);
    const latest = sorted[0], before = sorted.find((x) => x.at <= now - WEEK);
    return { id: r.id, type: r.type, name: r.name, today: latest && latest.at > now - WEEK ? latest.score : null, lastWeek: before?.score ?? null };
  }).filter((r) => r.today !== null).sort((a, b) => order(a.type) - order(b.type)) as { id: string; type: string; name: string; today: number; lastWeek: number | null }[];
}

export default function SkillSummary({ items }: { items: HistoryItem[] }) {
  const rows = summarise(items, Date.now());
  return <><Label>Skill summary</Label>
    <section className="plate dumb" aria-label="Skill summary">
      {rows.length === 0 ? <p className="aside" style={{ margin: 0 }}>Nothing practised in the last 7 days.</p> : <>
        <div className="legend"><span><i className="b" />Last week</span><span><i className="a" />Today</span></div>
        {rows.map((r, i) => {
          const { today: after, lastWeek: before } = r;
          const text = before === null ? `Change in ${r.name}: ${after} of 5 today, first time` : `Change in ${r.name}: ${before} last week, ${after} today, out of 5`;
          return <div key={r.id}>
            {(i === 0 || rows[i - 1].type !== r.type) && <div className="dtype"><Label>{TYPES[order(r.type)]?.[1] ?? r.type}</Label></div>}
            <div className="drow">
              <b>{r.name}</b>
              <span className="track" role="img" aria-label={text} title={text}>
                {before !== null && <><u style={{ left: pos(Math.min(before, after)), width: `${(Math.abs(after - before) / 4) * 100}%` }} /><i className="b" style={{ left: pos(before) }} /></>}
                <i className="a" style={{ left: pos(after) }} />
              </span>
            </div>
          </div>;
        })}
        <div className="drow scale" aria-hidden="true"><b /><span className="track">{[1, 2, 3, 4, 5].map((n) => <em key={n} style={{ left: pos(n) }}>{n}</em>)}</span></div>
      </>}
    </section></>;
}
