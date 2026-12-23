import { type Activity } from "../api";
import { movement, period, practiceDays, streak } from "../review";
import WeekDots from "./WeekDots";

type Props = { items: Activity[]; due: number; planned?: number[]; onOpen: () => void };

/** This week at a glance: practice days, the streak, what moved, and the way into the review. */
export default function WeekCard({ items, due, planned, onOpen }: Props) {
  const days = practiceDays(items), week = period("week", 0), { improved, slipped } = movement(items, week);
  return <section className="sheet stack weekcard" aria-labelledby="wk">
    <div className="cardhead"><h2 id="wk">This week</h2><span className="pill live">{streak(days)}-day streak</span></div>
    <WeekDots monday={week.start} days={days} planned={planned} />
    <div className="weeksum">
      {improved.length > 0 && <span className="up">&#9650; {improved.length} improved</span>}
      {slipped.length > 0 && <span className="down">&#9660; {slipped.length} slipped</span>}
      {due > 0 && <span>{due} due</span>}
    </div>
    <button className="btn2" onClick={onOpen}>See your week</button>
  </section>;
}
