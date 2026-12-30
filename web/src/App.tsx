import { useEffect, useState } from "react";
import GoalForm from "./components/GoalForm";
import History from "./screens/History";
import Interview from "./screens/Interview";
import Mock, { discardPushback, hasSavedPushback } from "./screens/Mock";
import Practice, { hasDraft } from "./screens/Practice";
import PracticeHome from "./screens/PracticeHome";
import Today from "./screens/Today";
import Review from "./screens/Review";
import useIsDesktop from "./layout/useIsDesktop";
import Sidebar from "./layout/desktop/Sidebar";
import TabBar from "./layout/phone/TabBar";
import AccountMenu from "./components/AccountMenu";
import Progress from "./screens/Progress";
import { forgetLearner, watchAccount, type Gone } from "./account";
import DeleteAccount, { Deleted, Unfinished } from "./components/DeleteAccount";
import Lessons from "./screens/Lessons";
import { PractiseContext } from "./lessons/LessonBody";
import type { Lesson } from "./lessons";
import { getGoal, getProgress, LEARNER, setLearner, submitSample, type PracticeKind, type Result } from "./api";
import Feedback from "./screens/Feedback";
import type { CaseRequest } from "./components/CaseDaySheet";
import { keepSample, pendingSample, SAMPLE } from "./sample";
import { authEnabled, signInWithGoogle, signOutNow, watchSession, type Session } from "./auth";
import { Bar, Label, Logo } from "./components/ui";
import { CoachProvider } from "./coach/Coach";

const TABS = ["Today", "Practice", "Lessons", "Interview prep", "Progress", "History"] as const;
/** The tab bar has no room for Lessons: on a phone it opens from the foot of Practice, and Practice stays marked. */
const PHONE_TABS = TABS.filter((t) => t !== "Lessons");
type Tab = (typeof TABS)[number];

export default function App() {
  const [session, setSession] = useState<Session | undefined>(undefined); // undefined = still checking
  const [gone, setGone] = useState<Gone | null>(null); // the account was deleted, or a deletion stopped part-way
  const [deleted, setDeleted] = useState(false);        // this device just deleted the account
  useEffect(() => watchSession((s) => { if (s) { setLearner(s.uid); setDeleted(false); } setSession(s); }), []);
  useEffect(() => watchAccount(setGone), []);
  // Both states are final, and a device left on "deleting" may never hear the rest. Runs after the screens have closed.
  useEffect(() => { if (gone) forgetLearner(LEARNER); }, [gone]);
  const leave = () => signOutNow().then(() => setGone(null));
  const onDeleted = () => { setGone(null); setSession(null); setDeleted(true); forgetLearner(LEARNER); void signOutNow(); };
  if (gone) return <main className="app">{gone === "deleting" ? <Unfinished onDeleted={onDeleted} onSignOut={() => void leave()} /> : <Deleted onDone={() => void leave()} />}</main>;
  if (session === undefined) return <main className="app"><p className="aside">Loading…</p></main>;
  if (session === null) return <SignIn deleted={deleted} />;
  return <CoachProvider><Signed name={session.name} out={authEnabled ? signOutNow : null} onDeleted={onDeleted} /></CoachProvider>;
}

function SignIn({ deleted }: { deleted: boolean }) {
  const [err, setErr] = useState("");
  const [answer, setAnswer] = useState(pendingSample);
  const [open, setOpen] = useState(() => pendingSample() !== "");
  const desktop = useIsDesktop();
  const signIn = () => signInWithGoogle().catch((e) => setErr(String(e.message || e)));
  const getFeedback = () => { keepSample(answer.trim()); void signIn(); };
  return <>
    {desktop && <header className="topbar"><Logo /></header>}
    <main className="app" style={{ gap: 56 }}>
      {!desktop && <div><Logo /></div>}
      {deleted && <section className="sheet erasedone" role="status"><h2>Your account is deleted</h2>
        <p>Any remaining copies in our databases are cleared within a day, then age out of recovery storage. You can also remove PM Tutor from your Google Account’s connections.</p></section>}
      <section className="landing" aria-labelledby="h">
        <div>
          <h1 id="h">Practise product management, scored on <span className="wavy">your own words</span></h1>
          <p className="lead" style={{ marginBottom: 28, fontSize: 19 }}>Work a case written for you, then see which of your words earned each score.</p>
          <div className="actions"><button className="btn inline" onClick={signIn}>Continue with Google</button>{!open && <button className="btn2" onClick={() => setOpen(true)}>Try a sample case, 2 minutes</button>}</div>
          <p className="aside" style={{ fontSize: 15 }}>Your practice is saved under your Google sign-in. You can delete it at any time.</p>
          {err && <p className="err" role="alert">{err}</p>}
        </div>
        {open && <section className="sticker stack" style={{ flex: "1 1 380px", gap: 12 }} aria-labelledby="sc">
          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}><Label>Sample case</Label><span className="pill">Prioritization</span></div>
          <h2 id="sc">{SAMPLE.title}</h2>
          <p className="lead" style={{ fontSize: 16 }}>{SAMPLE.context}</p>
          <label htmlFor="sa" className="serif" style={{ fontSize: 18 }}>{SAMPLE.ask}</label>
          <textarea id="sa" rows={4} value={answer} onChange={(e) => { setAnswer(e.target.value); keepSample(e.target.value.trim()); }} placeholder="Say what you would do first, and what you would leave for later." />
          <p className="aside" style={{ margin: 0, fontSize: 14 }}>Feedback needs a Google sign-in. Your answer is kept and graded as soon as you are in.</p>
          <div className="actions"><button className="btn inline" disabled={answer.trim().length < 20} onClick={getFeedback}>Get feedback</button></div>
        </section>}
      </section>
      <section aria-labelledby="how"><h2 id="how" style={{ marginBottom: 22, fontSize: 28 }}>How it works</h2>
        <ol className="how">
          <li><span className="n">1</span><div><h3>Practise</h3><div className="aside" style={{ fontSize: 15, margin: 0, fontStyle: "normal", fontFamily: "var(--font-sans)" }}>Cases, customer interviews and mock interviews.</div></div></li>
          <li><span className="n">2</span><div><h3>See why you scored</h3><div className="aside" style={{ fontSize: 15, margin: 0, fontStyle: "normal", fontFamily: "var(--font-sans)" }}>Every score quotes the words you wrote.</div></div></li>
          <li><span className="n">3</span><div><h3>Come back when it is due</h3><div className="aside" style={{ fontSize: 15, margin: 0, fontStyle: "normal", fontFamily: "var(--font-sans)" }}>Reviews are scheduled by how well you know each skill.</div></div></li>
        </ol>
      </section>
    </main>
  </>;
}

function Signed({ name, out, onDeleted }: { name: string; out: (() => Promise<void>) | null; onDeleted: () => void }) {
  const [erasing, setErasing] = useState(false); // the delete-account screen is open
  const desktop = useIsDesktop();
  const [tab, setTab] = useState<Tab>("Today");
  const [leaving, setLeaving] = useState(false);
  const [finished, setFinished] = useState(false); // a graded case is on screen, so leaving needs no confirmation
  const [kind, setKind] = useState<PracticeKind | null>(null); // null shows the list of case types
  const [request, setRequest] = useState<CaseRequest>(); // how to start a case opened from the plan
  const [pushRun, setPushRun] = useState(0); // bumping it starts a fresh pushback exercise
  const [lessonRun, setLessonRun] = useState(0); // bumping it reopens the exercise a lesson sends you to
  const [week, setWeek] = useState<number | null>(null);
  const [askGoal, setAskGoal] = useState(false);
  const [review, setReview] = useState(false); // the weekly and monthly review, opened from Today
  const skipKey = `pm-tutor.goalskip.${LEARNER}`;
  const refresh = () => { getProgress().then((p) => setWeek(p.sessions_week)).catch(() => {}); };
  useEffect(() => {
    refresh();
    getGoal().then((g) => { if (!g.goal && !localStorage.getItem(skipKey)) setAskGoal(true); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (t: Tab) => { setErasing(false); setTab(t); setReview(false); setRequest(undefined); refresh(); };
  // "← Practice" and "Back to practice" share this. A finished case is already graded and recorded in History, so it just leaves and refreshes the counts.
  // An unfinished one asks first, and keeps the draft (or the pushback replies) so it can be picked up again.
  const exitPractice = () => { setKind(null); setRequest(undefined); refresh(); };
  const leavePractice = () => { if (!finished && kind && (hasDraft(kind) || (kind === "pushback" && hasSavedPushback()))) setLeaving(true); else exitPractice(); };
  const [sample, setSample] = useState(pendingSample);
  const [sampleResult, setSampleResult] = useState<Result | null>(null);
  const [sampleErr, setSampleErr] = useState("");
  const [sampleUsed, setSampleUsed] = useState(false); // the one graded sample was had already: retrying cannot help
  const gradeSample = () => {
    setSampleErr("");
    submitSample(sample).then((r) => { keepSample(""); setSampleResult(r); refresh(); }).catch((e) => {
      if ((e as { status?: number }).status === 410) { keepSample(""); setSampleUsed(true); }
      setSampleErr((e as Error).message);
    });
  };
  useEffect(() => { if (sample) gradeSample(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const leaveSample = (t: Tab) => { keepSample(""); setSample(""); setSampleResult(null); setTab(t); };

  /** From a lesson to its exercise, even when that screen is already showing the feedback the lesson opened over. */
  const practise = (k: Lesson["practise"]) => {
    setLessonRun((n) => n + 1);
    if (k === "mock") { go("Interview prep"); return; }
    setFinished(false); setKind(k); go("Practice");
  };

  if (sample) return <>
    {desktop && <header className="topbar"><Logo /></header>}
    <main className="app">
      {sampleResult
        ? <Feedback result={sampleResult} items={SAMPLE.items} onNext={() => leaveSample("Practice")} onDone={() => leaveSample("Practice")} />
        : sampleErr
          ? <><h1>Your sample answer</h1><p className="err" role="alert">{sampleErr}</p><div className="actions">{!sampleUsed && <button className="btn inline" onClick={gradeSample}>Try again</button>}<button className={sampleUsed ? "btn inline" : "btn2"} onClick={() => leaveSample("Practice")}>{sampleUsed ? "Go to practice" : "Skip to practice"}</button></div></>
          : <><div><h1>Grading your sample answer</h1><p className="aside">Scoring it against the rubric, using your own words as evidence. About 15 seconds.</p></div><div className="sheet" aria-busy="true"><Bar pct={40} /></div></>}
    </main></>;

  if (askGoal) return <>
    {desktop && <header className="topbar"><Logo /></header>}
    <main className="app"><section className="sticker hero stack gate" style={{ maxWidth: 560, margin: "24px auto 0" }} aria-labelledby="g">
      <Label>After sign-up, step 1 of 1</Label>
      <h1 id="g">Do you have an interview coming up?</h1>
      <p className="aside" style={{ margin: "0 0 6px" }}>Optional. A goal tells the tutor what to practise and when.</p>
      <GoalForm onSaved={() => { setAskGoal(false); setTab("Interview prep"); }} onSkip={() => { try { localStorage.setItem(skipKey, "1"); } catch { /* storage unavailable */ } setAskGoal(false); }} />
    </section></main></>;

  const onDelete = out ? () => { setLeaving(false); setErasing(true); window.scrollTo?.(0, 0); } : undefined;
  return <PractiseContext.Provider value={practise}><div className="shell">
    {desktop && <Sidebar tabs={TABS} tab={tab} kind={kind} go={go} openKind={(k) => { setRequest(undefined); setKind(k); }} account={<AccountMenu name={name} week={week} out={out} onDelete={onDelete} className="side" />} />}
    <main className="app">
      {erasing && <DeleteAccount onBack={() => setErasing(false)} onHistory={() => go("History")} onDeleted={onDeleted} />}
      {!erasing && <>
      {!desktop && <AccountMenu name={name} week={week} out={out} onDelete={onDelete} className="top" />}
      {tab === "Today" && !review && <Today go={{ practice: (k) => { setKind(k); go("Practice"); }, interview: () => go("Interview prep"), progress: () => go("Progress"), review: () => setReview(true) }} />}
      {tab === "Today" && review && <Review onBack={() => setReview(false)}
        onPractise={(s) => { if (s.kind === "mock") go("Interview prep"); else { setKind(s.kind); go("Practice"); } }} />}
      {tab === "Practice" && !kind && <PracticeHome onPick={(k) => { setRequest(undefined); setKind(k); }} onLessons={() => { go("Lessons"); window.scrollTo?.(0, 0); }} />}
      {tab === "Lessons" && <Lessons onBack={() => go("Practice")} />}
      {tab === "Practice" && kind && <>
        {!desktop && <button className="link back" onClick={leavePractice}>&larr; Practice</button>}
        {kind === "pushback"
          ? <Mock key={`push${pushRun}.${lessonRun}`} kind="pushback" request={request} onExit={exitPractice} onAgain={() => { setRequest(undefined); setPushRun((n) => n + 1); refresh(); }} />
          : <Practice key={`${kind}.${lessonRun}`} kind={kind} request={request} goList={leavePractice} goHistory={() => go("History")} onResult={(shown) => { setFinished(shown); if (shown) refresh(); }} />}
      </>}
      {tab === "Interview prep" && <Interview key={lessonRun} onChange={refresh} onPractise={(k, how) => { go("Practice"); setRequest(how); setFinished(false); setPushRun((n) => n + 1); setKind(k); }} />}
      {tab === "Progress" && <Progress goInterview={() => go("Interview prep")} />}
      {tab === "History" && <History onRetake={(c) => { setKind(c.type); go("Practice"); }} onNew={(k) => { setKind(k as PracticeKind); go("Practice"); }} />}
      </>}
    </main>
    {leaving && <div className="sheetwrap" onClick={() => setLeaving(false)}>
      <div className="leave" role="dialog" aria-modal="true" aria-labelledby="lv" onClick={(e) => e.stopPropagation()}>
        <h2 id="lv" style={{ fontSize: 24, margin: 0 }}>Leave this case?</h2>
        <p style={{ margin: 0, fontSize: 17, lineHeight: 1.5 }}>{kind === "pushback" ? "Your replies so far are kept. You can pick the exercise up from Practice." : "Your answer so far is kept as a draft, and the timer keeps its place. You can pick the case up from Practice."}</p>
        <div className="leaveacts"><button className="btn2" onClick={() => { setLeaving(false); exitPractice(); }}>Leave</button><button className="btn" autoFocus onClick={() => setLeaving(false)}>Keep writing</button></div>
        {kind === "pushback" && <button className="link" onClick={() => { discardPushback(); setLeaving(false); setKind(null); }}>Quit and discard this exercise</button>}
      </div></div>}
    {!desktop && !erasing && <TabBar tabs={PHONE_TABS} tab={tab === "Lessons" ? "Practice" : tab} go={go} />}
  </div></PractiseContext.Provider>;
}
