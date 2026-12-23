import { useEffect, useState } from "react";
import { DEFAULT_DAYS, getActivity, getGoal, getProgress, type Activity, type GoalState, type Progress, type Skill } from "../api";
import { Label } from "../components/ui";
import WeekDots from "../components/WeekDots";
import ReviewDesktop from "../layout/desktop/Review";
import ReviewPhone from "../layout/phone/Review";
import useIsDesktop from "../layout/useIsDesktop";
import { dayKey, daysIn, dueSoon, inPeriod, longestRun, movement, period, planned, practiceDays, streak, typeCounts, weekday, type Change, type Period, type Range } from "../review";
import { useOnReturn } from "../sync";

const short = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const monthName = (d: Date) => d.toLocaleDateString("en-GB", { month: "long" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
function periodLabel(range: Range, p: Period, current: boolean) {
  if (range === "month") return `${monthName(p.start)} ${p.start.getFullYear()}`;
  const last = daysIn(p)[6];
  const from = p.start.getMonth() === last.getMonth() ? String(p.start.getDate()) : short(p.start);
  return `${from}\u2013${short(last)}${current ? " \u00b7 so far" : ""}`;
}

/** The weekly and monthly review: practice days, what improved or slipped, and what is due. No model call. */
export default function Review({ onBack, onPractise }: { onBack: () => void; onPractise: (s: Skill) => void }) {
  const [items, setItems] = useState<Activity[] | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [goal, setGoal] = useState<GoalState | null>(null);
  const [err, setErr] = useState("");
  const [range, setRange] = useState<Range>("week");
  const [back, setBack] = useState(0);
  const desktop = useIsDesktop();
  const load = (failed: (m: string) => void) => {
    getActivity().then(setItems, (e) => failed(String(e.message)));
    getProgress().then(setProgress, (e) => failed(String(e.message)));
    getGoal().then(setGoal, () => {});
  };
  useEffect(() => { load(setErr); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useOnReturn(() => load(() => {}));
  if (err) return <p className="err">Could not load your review: {err}</p>;
  if (!items || !progress) return <p className="aside">Loading\u2026</p>;

  const p = period(range, back), current = back === 0, days = practiceDays(items);
  const attempts = inPeriod(items, p), cases = attempts.filter((a) => a.first).length;
  const weekdays = goal?.goal ? goal.goal.days ?? DEFAULT_DAYS : undefined;
  const kept = weekdays && planned(days, weekdays, p, new Date(), range === "month" && current);
  const practised = daysIn(p).filter((d) => days.has(dayKey(d))).length;
  const { improved, slipped } = movement(items, p);
  const skill = new Map(progress.skills.map((s) => [s.id, s]));

  const changes = (title: string, list: Change[], up: boolean) => {
    const id = `rv-${title.toLowerCase()}`;
    return list.length > 0 && <section className="sheet stack rv" aria-labelledby={id}>
      <div className="rvhead"><h2 id={id}>{title}</h2><span>{range === "week" ? plural(list.length, "skill") : `vs before ${monthName(p.start)}`}</span></div>
      <ul>{list.map((c) => <li key={c.skill} className="rvrow">
        <div><span className="serif">{skill.get(c.skill)?.name ?? c.skill}</span><span className="meta">{skill.get(c.skill)?.group} &middot; {plural(c.cases, "case")}</span></div>
        <span className="meta">{c.before.toFixed(1)} &rarr; {c.after.toFixed(1)}</span>
        <b className={up ? "up" : "down"} aria-label={`${up ? "up" : "down"} ${Math.abs(c.delta).toFixed(1)}`}>{up ? "\u25b2" : "\u25bc"} {Math.abs(c.delta).toFixed(1)}</b>
      </li>)}</ul>
    </section>;
  };
  const quiet = (text: string, sub: string) => <section className="sheet stack rv"><h2>{text}</h2><p className="aside" style={{ margin: 0 }}>{sub}</p></section>;
  const moved = attempts.length === 0
    ? quiet(current ? `Nothing graded yet this ${range}` : `Nothing graded that ${range}`, current ? "One case is enough to see what moved." : "There is nothing to compare.")
    : improved.length + slipped.length === 0
      ? quiet("No big moves", "No skill changed by half a point or more. Retakes are not counted.")
      : <>{changes("Slipped", slipped, false)}{changes("Improved", improved, true)}</>;

  const due = dueSoon(progress.skills);
  const stat = (n: string, label: string) => <div><b className="serif">{n}</b><span>{label}</span></div>;
  const summary = range === "week"
    ? <section className="sheet stack rv" aria-label="Days practised">
        <div className="rvhead"><Label>Days practised</Label><span>{plural(cases, "case")} graded</span></div>
        <b className="serif rvbig">{kept ? `${kept.done} of ${kept.total} planned` : plural(practised, "day")}</b>
        <WeekDots monday={p.start} days={days} planned={weekdays} />
      </section>
    : <section className="sheet rv rvstats" aria-label="This month in numbers">
        {stat(String(streak(days)), "current streak")}
        {stat(String(longestRun(days, p)), "longest in month")}
        {kept ? stat(`${kept.done} of ${kept.total}`, current ? "planned days so far" : "planned days") : stat(String(practised), "days practised")}
      </section>;
  const calendar = range === "month" && <section className="sheet rv" aria-label="Calendar">
      <div className="monthgrid" aria-hidden="true">{["M", "T", "W", "T", "F", "S", "S"].map((l, i) => <span key={i}>{l}</span>)}</div>
      <ol className="monthgrid">{daysIn(p).map((d) => {
        const done = days.has(dayKey(d));
        return <li key={d.getDate()} style={d.getDate() === 1 ? { gridColumnStart: weekday(d) + 1 } : undefined}
          className={(done ? "done" : "") + (dayKey(d) === dayKey(new Date()) ? " now" : "")} aria-label={`${d.getDate()} ${monthName(d)}: ${done ? "practised" : "not practised"}`}>
          <i aria-hidden="true">{d.getDate()}</i></li>;
      })}</ol>
    </section>;
  const side = range === "month"
    ? <section className="sheet stack rv" aria-labelledby="rv-types">
        <div className="rvhead"><h2 id="rv-types">Case types</h2><span>{plural(cases, "case")}</span></div>
        <ul>{typeCounts(items, p).map((t) => <li key={t.id} className="rvrow"><span className="serif">{t.label}</span><span />
          {t.count > 0 ? <b className="serif">{t.count}</b> : <span className="meta none">Not this month</span>}</li>)}</ul>
      </section>
    : current && <section className="sheet stack rv" aria-labelledby="rv-due">
        <div className="rvhead"><h2 id="rv-due">Due</h2><span>next 7 days</span></div>
        {due.length === 0 ? <p className="aside" style={{ margin: 0 }}>Nothing falls due this week.</p>
          : <ul>{due.map(({ skill: s, when }) => <li key={s.id} className="rvrow">
              <div><span className="serif">{s.name}</span><span className={"meta" + (s.due ? " none" : "")}>{s.group} &middot; {when}</span></div><span />
              <button className="link" onClick={() => onPractise(s)} aria-label={`Review ${s.name}`}>Review</button></li>)}</ul>}
      </section>;

  const Layout = desktop ? ReviewDesktop : ReviewPhone;
  const older = items.some((a) => new Date(a.at) < p.start);
  return <Layout onBack={onBack}
    title={<h1>Your {range}</h1>}
    tabs={<div className="seg" role="group" aria-label="Period">
      {(["week", "month"] as const).map((r) => <button type="button" key={r} aria-pressed={range === r} onClick={() => { setRange(r); setBack(0); }}>{r === "week" ? "Week" : "Month"}</button>)}
    </div>}
    nav={<div className="rvnav">
      <button type="button" aria-label={`Previous ${range}`} disabled={!older} onClick={() => setBack(back + 1)}>&lsaquo;</button>
      <Label>{periodLabel(range, p, current)}</Label>
      <button type="button" aria-label={`Next ${range}`} disabled={current} onClick={() => setBack(back - 1)}>&rsaquo;</button>
    </div>}
    summary={summary} calendar={calendar} moved={moved} side={side} />;
}
