import { useEffect, useState } from "react";
import { DEFAULT_DAYS, getActivity, getGoal, getSkills, getToday, type Activity, type GoalState, type PracticeKind, type Skill, type Today as TodayData } from "../api";
import { Doodle, Label } from "../components/ui";
import { ago, fmtDate, parseDay, pickLine } from "../lib";
import { suggestedFor } from "../timer";
import { useOnReturn } from "../sync";
import GoalCard from "../components/GoalCard";
import WeekCard from "../components/WeekCard";
import TutorSheet from "../components/TutorSheet";
import { exerciseName, progressOf, savedSession, type Exercise } from "../tutor";
import useIsDesktop from "../layout/useIsDesktop";
import TodayDesktop from "../layout/desktop/Today";
import TodayPhone from "../layout/phone/Today";

/** Where a skill is trained: the mock interview lives in Interview prep, every other kind in Practice. */
export type Go = { practice: (k: PracticeKind) => void; interview: () => void; progress: () => void; review: () => void };
const open = (s: Skill, go: Go) => (s.kind === "mock" ? go.interview() : go.practice(s.kind));

/** The home tab: the weakest skill to work on, and the reviews that are due. Built from GET /today, no model call. */
export default function Today({ go }: { go: Go }) {
  const [data, setData] = useState<TodayData | null>(null);
  const [goal, setGoal] = useState<GoalState | null>(null);
  const [skills, setSkills] = useState<Skill[]>([]);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [err, setErr] = useState("");
  const [asking, setAsking] = useState(false);
  const desktop = useIsDesktop();
  // The cards beside today's pick fill in as they arrive; only /today can fail the screen.
  const loadCards = () => {
    getGoal().then(setGoal, () => {});
    getSkills().then(setSkills, () => {});
    getActivity().then(setActivity, () => {});
  };
  useEffect(() => { getToday().then(setData).catch((e) => setErr(String(e.message))); loadCards(); }, []);
  useOnReturn(() => { getToday().then(setData, () => {}); loadCards(); });
  if (err) return <p className="err">Could not load today: {err}</p>;
  if (!data) return <p className="aside">Loading…</p>;
  const { pick, due } = data;
  const days = goal?.days_left, g = goal?.goal;
  const goalLine = g && days !== null && days !== undefined && days >= 0
    ? `Goal: ${g.role}${g.interview_date ? `, interview on ${fmtDate(parseDay(g.interview_date))}` : ""}. ${days === 0 ? "Today is the day." : `${days} day${days === 1 ? "" : "s"} to go.`}` : "";
  const mins = Math.min(pick.kind === "mock" ? 15 : suggestedFor(pick.kind), goal?.goal?.minutes ?? 99);
  const what = pick.kind === "mock" ? "mock interview" : "case";
  const Layout = desktop ? TodayDesktop : TodayPhone;
  const plan = savedSession();
  const session = plan && activity ? progressOf(plan, activity) : null;
  const next: Exercise | null = session?.next ?? null;
  const paused = data.budget === "new_paused" || data.budget === "paused";
  const notice = data.budget === "paused"
    ? { title: "Grading and the tutor are paused until midnight UTC", body: "Today\u2019s shared allowance is used up. What you type is saved, so you can submit it tomorrow. Progress and History still work." }
    : { title: "New exercises are paused until midnight UTC", body: "The app has nearly used today\u2019s shared allowance. You can still finish what you started, open ready-made cases and review past work." };
  const toExercise = (k: Exercise) => (k === "mock" ? go.interview() : go.practice(k));
  return <><Layout
    session={next && <section className="sheet stack sessioncard" aria-labelledby="ses">
        <span className="label green">Your session · {session!.done} of {session!.total} done</span>
        <h2 id="ses" style={{ fontSize: 22, margin: 0 }}>Next: {exerciseName(next)}</h2>
        <button className="btn" onClick={() => toExercise(next)}>Start</button>
        <button className="link" onClick={() => setAsking(true)}>Change the plan</button>
      </section>}
    tutor={<section className="sheet stack" aria-labelledby="ask">
        <h2 id="ask" style={{ fontSize: 22, margin: 0 }}>Want something else?</h2>
        <p style={{ margin: 0, fontSize: 15 }}>Tell the tutor what you want to work on.</p>
        <button className="btn2" disabled={paused} onClick={() => setAsking(true)}>Ask the tutor</button>
        {paused && <p className="aside" style={{ margin: 0, fontSize: 14 }}>Back after midnight UTC.</p>}
      </section>}
    goal={goal && <GoalCard state={goal} skills={skills} onOpen={go.interview} />}
    week={activity && <WeekCard items={activity} due={due.length} planned={g ? g.days ?? DEFAULT_DAYS : undefined} onOpen={go.review} />}
    header={<div className="stack" style={{ gap: 6 }}>
      <Label>{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(/^(\w+) /, "$1 \u00b7 ")}</Label>
      <h1>Today</h1>
      {goalLine && <p className="aside" style={{ margin: 0 }}>{goalLine}</p>}
      {paused && <section role="status" className="note3 stack" style={{ gap: 6, marginTop: 8 }}>
        <h2 style={{ fontSize: 19 }}>{notice.title}</h2><p style={{ margin: 0 }}>{notice.body}</p></section>}
    </div>}
    pick={<section className="sticker hero stack today-pick" style={{ position: "relative" }} aria-labelledby="tp"><Doodle />
        <span className="label green">Today&#8217;s pick</span>
        <h2 id="tp" style={{ fontSize: 30 }}>{pick.name}</h2>
        <p className="lead">{pickLine(pick)} One short {what} will move it most.</p>
        <div className="pickfoot"><span className="aside" style={{ margin: 0, fontSize: 16 }}>about {mins} minutes</span><button className="btn inline" onClick={() => open(pick, go)}>Start</button></div>
      </section>}
    due={<section className="sheet stack" aria-labelledby="due">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
          <h2 id="due" style={{ fontSize: 24 }}>Due for review</h2>
          {due.length > 0 && <span className="aside" style={{ margin: 0, fontSize: 15, color: "var(--color-brick-text)" }}>{due.length} skill{due.length === 1 ? "" : "s"}</span>}
        </div>
        {due.length === 0
          ? <p className="aside" style={{ margin: 0 }}>Nothing is due. Reviews come back as your scores age.</p>
          : <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 0 }}>
              {due.map((s) => <li key={s.id} className="duerow">
                <div><span className="serif" style={{ fontSize: 18 }}>{s.name}</span>
                  <span className="meta"><b className="dueflag">Due now.</b> {s.evidence > 0 ? `${ago(s.last_practiced)}.` : "Not practised yet."}</span></div>
                {s.evidence > 0 ? <b className="serif" style={{ fontSize: 18 }}>{s.mastery}%</b> : <span className="notmeasured">Not measured yet</span>}
                <button className="link" onClick={() => open(s, go)} aria-label={`Review ${s.name}`} style={{ color: "var(--color-green-text)" }}>Review</button>
              </li>)}
            </ul>}
        <button className="link seeall" onClick={go.progress}>See all skills &rarr;</button>
      </section>} />
    {asking && <TutorSheet onClose={() => setAsking(false)} onPractice={go.practice} onInterview={go.interview} />}
  </>;
}
