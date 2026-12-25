import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_DAYS, deleteGoal, getGoal, getProgress, Goal, GoalState, JobBrief, MOCK_KINDS, MockKind, PracticeKind, putGoal, Skill } from "../api";
import JobAdFlow, { JobCard } from "../components/JobAd";
import CaseDaySheet, { CaseRequest } from "../components/CaseDaySheet";
import { Bar, Label } from "../components/ui";
import GoalForm, { GoalFormHandle } from "../components/GoalForm";
import { buildPlan, fmtDate, parseDay, PlanDay } from "../lib";
import PlanDaySheet from "../components/PlanDaySheet";
import Mock, { hasSavedMock } from "./Mock";
import { useCoach } from "../coach/Coach";
import { syncAll, useOnReturn } from "../sync";
import useIsDesktop from "../layout/useIsDesktop";
import InterviewDesktop from "../layout/desktop/Interview";
import InterviewPhone from "../layout/phone/Interview";

export default function Interview({ onChange, onPractise }: { onChange: () => void; onPractise: (kind: PracticeKind, request?: CaseRequest) => void }) {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [mocks, setMocks] = useState<Record<string, number>>({});
  const [gs, setGs] = useState<GoalState | null>(null);
  const [editing, setEditing] = useState(false);
  const formRef = useRef<GoalFormHandle>(null);
  const [kind, setKind] = useState<MockKind>("behavioral");
  const [mock, setMock] = useState(hasSavedMock);
  const [err, setErr] = useState("");
  const [allDays, setAllDays] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [picked, setPicked] = useState(false); // the learner chose a kind themselves, so the pinned button stops following the plan
  const [creating, setCreating] = useState(false); // "Set a goal" opens the form as its own screen
  const [rmErr, setRmErr] = useState("");
  const [openDay, setOpenDay] = useState<(PlanDay & { mock: MockKind }) | null>(null);
  const desktop = useIsDesktop();
  const [all, setAll] = useState<Skill[]>([]); // every skill: the job ad can ask for areas outside interview practice
  const [adOpen, setAdOpen] = useState(false);
  const [draftJob, setDraftJob] = useState<{ job: JobBrief; level: string } | null>(null); // read from an ad before there is a goal
  const [dropping, setDropping] = useState(false);
  const [openCase, setOpenCase] = useState<(PlanDay & { practice: PracticeKind }) | null>(null);
  const removeGoal = () => deleteGoal().then(() => { formRef.current?.discard(); setRemoving(false); setEditing(false); load(); onChange(); }, (e) => setRmErr(String(e.message)));
  const load = () => { getGoal().then(setGs).catch((e) => setErr(String(e.message))); };
  const loadSkills = () => getProgress().then((p) => { setAll(p.skills); setSkills(p.skills.filter((x) => x.interview_only)); setMocks(p.mocks ?? {}); }).catch((e) => setErr(String(e.message)));
  // a mock started on another device opens here too
  useEffect(() => { void loadSkills(); load(); syncAll().then(() => { if (hasSavedMock()) setMock(true); }, () => {}); }, []);
  useOnReturn(() => { if (mock) return; getGoal().then(setGs, () => {}); getProgress().then((p) => { setAll(p.skills); setSkills(p.skills.filter((x) => x.interview_only)); setMocks(p.mocks ?? {}); }, () => {}); });
  const planText = useMemo(() => {
    const goal = gs?.goal, d = gs?.days_left;
    if (gs && skills && (!goal?.interview_date || d === null || d === undefined || d < 0)) return "(no interview date is set, so there is no day-by-day plan; the learner is on the interview prep tab, choosing a mock)";
    if (!skills || !goal?.interview_date || d === null || d === undefined || d < 0) return null;
    return buildPlan(goal.interview_date, skills, mocks, new Date(), goal.days, { all, areas: goal.focus === "general" ? [] : goal.job?.areas.map((a) => a.id) ?? [] }).slice(0, 14).map((x) => `${fmtDate(x.date)}${x.today ? " (today)" : ""}: ${x.label}${x.note ? ` (${x.note})` : ""}`).join("\n");
  }, [gs, skills, mocks, all]);
  useCoach(planText !== null && !mock ? { phase: "plan", label: "Your interview plan", plan: planText } : null);
  if (err) return <p className="err">Could not load interview prep: {err}</p>;
  if (!skills || !gs) return <p className="aside">Loading…</p>;
  if (mock) return <Mock kind={kind} onExit={() => { setMock(false); onChange(); void loadSkills(); }} onAgain={() => { setMock(false); onChange(); void loadSkills(); setTimeout(() => setMock(true), 0); }} />;

  const weakest = [...skills].sort((a, b) => a.mastery - b.mastery);
  const { goal, days_left: days, crunch_days: crunch } = gs;
  const general = goal?.focus === "general";
  const job = general ? null : goal?.job ?? null; // kept while the goal is general skills, but not used
  const plan = goal?.interview_date && days !== null && days >= 0 ? buildPlan(goal.interview_date, skills, mocks, new Date(), goal.days, { all, areas: job?.areas.map((a) => a.id) ?? [] }) : null;
  const skillsOnly = job ? "interview skills and the job ad's skills" : "interview skills";
  const crunchFrom = goal?.interview_date ? new Date(parseDay(goal.interview_date).getTime() - crunch * 86400000) : null;
  const todayItem = plan?.find((d) => d.today);
  const followPlan = !picked && !!todayItem?.mock;
  const startKind: MockKind = followPlan ? todayItem!.mock! : kind;
  const formOpen = !!goal && editing || creating;
  const shown = plan ? plan.slice(0, 28) : [];
  const lead = shown.length ? shown[0].date.getDay() : 0; // Sunday = 0; the grid starts on Monday
  const pad = (lead + 6) % 7;

  /** The goal as saved, with a new job ad summary or without one. */
  const saveJob = async (g: Goal, next: JobBrief | null) => {
    setGs(await putGoal({ role: g.role, level: g.level, company_style: g.company_style, interview_date: g.interview_date, focus: g.focus ?? "interview", days: g.days ?? DEFAULT_DAYS, minutes: g.minutes ?? 20, job: next }));
    onChange();
  };
  const acceptAd = async (found: JobBrief, level: string) => {
    if (goal) await saveJob(goal, found); else { setDraftJob({ job: found, level }); setCreating(true); }
    setAdOpen(false);
  };
  const dropDialog = dropping && goal && <div className="sheetwrap" onClick={() => setDropping(false)} onKeyDown={(e) => { if (e.key === "Escape") setDropping(false); }}>
      <div className="leave" role="dialog" aria-modal="true" aria-labelledby="rj" onClick={(e) => e.stopPropagation()}>
        <h2 id="rj" style={{ fontSize: 24, margin: 0 }}>Remove this job ad?</h2>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5 }}>Your plan and mocks go back to your role and company style. Scores and history stay.</p>
        {rmErr && <p className="err" role="alert" style={{ margin: 0 }}>{rmErr}</p>}
        <div className="leaveacts"><button className="btn2 danger" onClick={() => void saveJob(goal, null).then(() => setDropping(false), (e) => setRmErr(String(e.message)))}>Remove ad</button><button className="btn" autoFocus onClick={() => setDropping(false)}>Keep it</button></div>
      </div></div>;

  const removeDialog = removing && <div className="sheetwrap" onClick={() => setRemoving(false)} onKeyDown={(e) => { if (e.key === "Escape") setRemoving(false); }}>
      <div className="leave" role="dialog" aria-modal="true" aria-labelledby="rg" onClick={(e) => e.stopPropagation()}>
        <h2 id="rg" style={{ fontSize: 24, margin: 0 }}>Remove your interview goal?</h2>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5 }}>Your plan goes away and practice goes back to all skills. Your scores and history stay.</p>
        {rmErr && <p className="err" role="alert" style={{ margin: 0 }}>{rmErr}</p>}
        <div className="leaveacts"><button className="btn2 danger" onClick={() => void removeGoal()}>Remove goal</button><button className="btn" autoFocus onClick={() => setRemoving(false)}>Keep goal</button></div>
      </div></div>;
  if (adOpen) return <JobAdFlow accept={goal ? "Use in my plan" : "Continue"} onAccept={acceptAd} onClose={() => setAdOpen(false)} />;
  // The form is the whole screen. It sits outside the two layouts, so resizing never remounts it mid-edit.
  if (formOpen) return <>
    <section className="sheet stack goalform" aria-labelledby="gf" style={{ maxWidth: 560 }}>
          <button type="button" className="link backlink" onClick={async () => { await formRef.current?.flush(); setEditing(false); setCreating(false); setDraftJob(null); if (goal) { load(); onChange(); } }}>&larr; Interview prep</button>
          <h1 id="gf">{goal ? "Edit your interview" : "Your interview"}</h1>
          <GoalForm ref={formRef} auto={!!goal} job={goal ? undefined : draftJob?.job}
            initial={goal ?? (draftJob ? { role: draftJob.job.title, level: draftJob.level, company_style: "", interview_date: "" } : null)}
            onSaved={() => { setEditing(false); setCreating(false); setDraftJob(null); load(); onChange(); }} onSkip={() => { setEditing(false); setCreating(false); setDraftJob(null); }} skipLabel="Cancel" />
          {goal && <button type="button" className="link rmlink" onClick={() => setRemoving(true)}>Remove this goal</button>}
        </section>
    {removeDialog}
  </>;
  const Layout = desktop ? InterviewDesktop : InterviewPhone;
  return <>
    <Layout
      goal={!goal
      ? <><h1 className="pagetitle">Interview prep</h1>
        <section className="sheet stack goalcard" aria-labelledby="gp">
          <h2 id="gp" style={{ fontSize: 22, margin: 0 }}>Have an interview coming up?</h2>
          <p className="aside" style={{ margin: 0 }}>Optional. Set a date and the tutor plans your practice.</p>
          <div className="actions"><button className="btn2" onClick={() => setCreating(true)}>Set a goal</button><button className="btn2" onClick={() => setAdOpen(true)}>Start from a job ad</button></div>
        </section></>
      : <section className="sheet stack goalcard" aria-labelledby="gh">
          <h1 className="pagetitle">Interview prep</h1>
          <div className="goalrow"><h2 id="gh" style={{ fontSize: 24, margin: 0 }}>{days !== null && days !== undefined && days >= 0 ? (days === 0 ? "Interview today" : `${days} day${days === 1 ? "" : "s"} to go`) : goal.role}</h2>
            <button className="link" style={{ color: "var(--color-green-text)" }} onClick={() => setEditing(true)}>Edit</button></div>
          <p className="aside" style={{ margin: 0 }}>{goal.role}{goal.interview_date ? `, ${parseDay(goal.interview_date).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}` : ""}</p>
          {(!goal.interview_date || days === null || days < 0) && <p className="aside" style={{ margin: 0 }}>{goal.interview_date && days !== null ? `Your interview date, ${fmtDate(parseDay(goal.interview_date))}, has passed.` : "No date set yet, so there is no countdown."}</p>}
          {crunchFrom && days !== null && days >= 0 && <p className="dot" style={{ margin: 0 }}>{days <= crunch ? `Practice is ${skillsOnly} only now` : `From ${fmtDate(crunchFrom)}: ${skillsOnly} only`}</p>}
        </section>}
      job={goal && !general && <JobCard job={job} skills={all} onPaste={() => setAdOpen(true)} onRemove={() => { setRmErr(""); setDropping(true); }} />}
      plan={plan && <section className="sheet plan" aria-labelledby="pl">
      <h2 id="pl" style={{ fontSize: 26 }}>Your plan</h2>
      <p className="aside" style={{ margin: "4px 0 0", fontSize: 15 }}>Choose a day to practise it now.</p>
      <div className="calwrap"><div className={`cal${allDays ? " all" : ""}`} role="list">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="label calhead" aria-hidden="true">{d}</div>)}
        {Array.from({ length: pad }, (_, i) => <div key={`p${i}`} className="pad" aria-hidden="true" />)}
        {shown.map((d, i) => {
          const cls = `day ${d.kind === "day" ? "final" : d.kind}${d.today ? " today" : ""}${d.ad ? " ad" : ""}`, mock = d.mock, practice = d.practice;
          const body = <><span className="dn">{fmtDate(d.date)}{d.today ? " · today" : ""}</span><span className="dl">{d.label}</span>{d.note && <span className="dnote">{d.note}</span>}{d.ad && <span className="dad">in the job ad</span>}</>;
          return <div key={d.date.toISOString()} role="listitem" className={`daycell${i >= 4 ? " late" : ""}`}>
            {mock || practice ? <button type="button" className={cls} aria-haspopup="dialog" onClick={() => { if (practice) setOpenCase({ ...d, practice }); else setOpenDay({ ...d, mock: mock! }); }}>{body}<span className="dstart"><span className="dstxt">Practise <span aria-hidden="true">&rarr;</span></span><svg width="10" height="16" viewBox="0 0 10 16" aria-hidden="true"><path d="M2 2l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg></span></button>
              : <div className={cls}>{body}</div>}
          </div>;
        })}
      </div></div>
      {shown.length > 4 && <button className="link showall" aria-expanded={allDays} onClick={() => setAllDays((v) => !v)}>{allDays ? "Show fewer days" : `Show all ${shown.length} days`}</button>}
      {plan.length > shown.length && <p className="aside" style={{ fontSize: 15 }}>{plan.length - shown.length} more days until the interview.</p>}
    </section>}
      mock={<div className="split mockrow" style={{ alignItems: "flex-start", gap: 28 }}>
      <section className="sticker stack mockblock" style={{ flex: "1 1 380px", padding: "24px 28px", gap: 14 }} aria-labelledby="mk">
        <Label>Mock interview</Label>
        <h2 id="mk" style={{ fontSize: 26 }}>{MOCK_KINDS.find((k) => k.id === startKind)?.label}, five questions</h2>
        {job && job.topics.length > 0 && <p className="aside" style={{ margin: 0 }}>Written around the job ad: {job.topics.join(", ")}.</p>}
        {goal?.company_style && <p className="aside" style={{ margin: 0 }}>Written for this company style: {goal.company_style}.</p>}
        <p style={{ margin: 0 }}>Answer out loud or in writing. The interviewer follows up on your weakest point, with no hints until the end.</p>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: 8 }}>
          <legend className="label" style={{ padding: 0, marginBottom: 8 }}>Kind</legend>
          <div className="chips">{MOCK_KINDS.map((k) => <button type="button" key={k.id} className="chip" aria-pressed={startKind === k.id} onClick={() => { setKind(k.id); setPicked(true); }}>{k.label}</button>)}</div>
        </fieldset>
        <div className="actions startbar">{plan && !followPlan && !picked && <span className="startnote">Optional extra practice</span>}{!desktop && <button className="btn2 askcoach" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>}<button className="btn inline" onClick={() => { setKind(startKind); setMock(true); }}>Start mock interview</button></div>
      </section>
      <section className="sheet" aria-labelledby="rd" style={{ flex: "1 1 380px" }}>
        <h2 id="rd" style={{ fontSize: 26 }}>Readiness: weakest first</h2>
        <p className="aside" style={{ margin: "4px 0 18px", fontSize: 15 }}>Mastery of the four interview skills.</p>
        <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 16 }}>
          {weakest.map((s) => <li key={s.id} className={"stack" + (s.evidence > 0 ? "" : " unmeasured")} style={{ gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span className="serif" style={{ fontSize: 17 }}>{s.name}</span>{s.evidence > 0 ? <b className="serif" style={{ fontSize: 20 }}>{s.mastery}%</b> : <span className="notmeasured">Not measured yet</span>}</div>
            <Bar pct={s.evidence > 0 ? s.mastery : 0} />{s.due && <span className="dot">due now</span>}
          </li>)}
        </ul>
      </section>
    </div>} />
    {removeDialog}
    {dropDialog}
    {openCase && <CaseDaySheet day={openCase} topics={job?.topics ?? []} onClose={() => setOpenCase(null)} onStart={(request) => { setOpenCase(null); onPractise(openCase.practice, request); }} />}
    {openDay && <PlanDaySheet day={openDay} mocks={mocks} onClose={() => setOpenDay(null)} onStart={(k) => { setOpenDay(null); setKind(k); setMock(true); }} />}
  </>;
}
