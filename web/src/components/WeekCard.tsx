import { HistoryItem } from "../api";

const key = (d: Date) => d.toDateString();
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Retakes count: any day with a graded attempt is a practice day. */
const practiceDays = (items: HistoryItem[]) => new Set(items.flatMap((h) => [h.at, ...(h.attempts ?? []).map((a) => a.at)]).filter((x): x is string => !!x).map((x) => key(new Date(x))));

/** This week's practice days, Monday first, and the run of days up to today. A day not yet practised does not break the run. */
export default function WeekCard({ items }: { items: HistoryItem[] }) {
  const days = practiceDays(items), now = new Date(), monday = addDays(now, -((now.getDay() + 6) % 7));
  let streak = 0;
  for (let d = days.has(key(now)) ? now : addDays(now, -1); days.has(key(d)); d = addDays(d, -1)) streak++;
  return <section className="sheet stack weekcard" aria-labelledby="wk">
    <div className="cardhead"><h2 id="wk">This week</h2><span className="pill live">{streak}-day streak</span></div>
    <ol className="weekdots">{["M", "T", "W", "T", "F", "S", "S"].map((l, i) => {
      const d = addDays(monday, i), done = days.has(key(d));
      return <li key={i} className={(done ? "done" : "") + (key(d) === key(now) ? " now" : "")} aria-label={`${d.toLocaleDateString("en-GB", { weekday: "long" })}: ${done ? "practised" : "not practised"}`}>
        <i aria-hidden="true">{done ? "\u2713" : ""}</i><span aria-hidden="true">{l}</span></li>;
    })}</ol>
  </section>;
}
