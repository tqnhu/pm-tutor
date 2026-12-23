import { GoalState, Skill } from "../api";
import { fmtDate, parseDay } from "../lib";
import { Bar, Label } from "./ui";

/** The interview goal on Today: when it is, and how ready. Readiness is the mean of the interview skills, unmeasured ones counting as 0. */
export default function GoalCard({ state, skills, onOpen }: { state: GoalState; skills: Skill[]; onOpen: () => void }) {
  const g = state.goal, days = state.days_left;
  if (!g) return <section className="sheet stack goalready">
    <p style={{ margin: 0 }}>Interview coming up? Set a goal and the tutor adds interview practice.</p>
    <button className="link" onClick={onOpen}>Set a goal</button>
  </section>;
  const interview = skills.filter((s) => s.interview_only);
  const ready = interview.length ? Math.round(interview.reduce((t, s) => t + (s.evidence > 0 ? s.mastery : 0), 0) / interview.length) : null;
  const upcoming = !!g.interview_date && days !== null && days >= 0;
  return <section className="sheet stack goalready" aria-label="Your interview">
    <Label>{upcoming ? "Upcoming interview" : "Your goal"}</Label>
    <div className="cardhead"><h2>{upcoming ? (days === 0 ? "Today" : `${days} day${days === 1 ? "" : "s"} to go`) : g.role}</h2>
      {ready !== null && <b className="serif ready">{ready}% ready</b>}</div>
    {upcoming && <p className="aside" style={{ margin: 0 }}>{g.role}, {fmtDate(parseDay(g.interview_date))}</p>}
    {ready !== null && <><Bar pct={ready} />
      <ul>{interview.map((s) => <li key={s.id}><span>{s.name}</span><b>{s.evidence > 0 ? `${s.mastery}%` : "Not measured"}</b></li>)}</ul></>}
    <button className="link" onClick={onOpen}>Open interview prep &rarr;</button>
  </section>;
}
