import { addDays, dayKey, weekday } from "../review";

/** A week of practice days, Monday first. With `planned` weekdays, the others are drawn as days off. */
export default function WeekDots({ monday, days, planned }: { monday: Date; days: Set<string>; planned?: number[] }) {
  const today = dayKey(new Date());
  return <ol className="weekdots">{["M", "T", "W", "T", "F", "S", "S"].map((l, i) => {
    const d = addDays(monday, i), done = days.has(dayKey(d));
    const cls = [done && "done", dayKey(d) === today && "now", planned && !planned.includes(weekday(d)) && "off"].filter(Boolean).join(" ");
    return <li key={i} className={cls} aria-label={`${d.toLocaleDateString("en-GB", { weekday: "long" })}: ${done ? "practised" : "not practised"}`}>
      <i aria-hidden="true">{done ? "\u2713" : ""}</i><span aria-hidden="true">{l}</span></li>;
  })}</ol>;
}
