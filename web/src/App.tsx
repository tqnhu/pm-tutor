import { useEffect, useState } from "react";
import Practice from "./screens/Practice";
import Skills from "./screens/Skills";
import Soon from "./screens/Soon";
import Today from "./screens/Today";
import { setLearner, type Kind } from "./api";
import { authEnabled, signInWithGoogle, signOutNow, watchSession, type Session } from "./auth";
import { Squiggle, Title } from "./components/ui";

const TABS = ["Today", "Practice", "Skills", "Interview"] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const [session, setSession] = useState<Session | undefined>(undefined); // undefined = still checking
  const [err, setErr] = useState("");
  useEffect(() => watchSession((s) => { if (s) setLearner(s.uid); setSession(s); }), []);
  if (session === undefined) return <main className="app"><p className="aside">Loading…</p></main>;
  if (session === null) return <main className="app">
    <Title title="PM tutor" sub="Sign in to keep your practice and progress." />
    <button className="btn" onClick={() => signInWithGoogle().catch((e) => setErr(String(e.message || e)))}>Continue with Google</button>
    {err && <p className="err">{err}</p>}
  </main>;
  return <Signed out={authEnabled ? signOutNow : null} />;
}

function Signed({ out }: { out: (() => Promise<void>) | null }) {
  const [tab, setTab] = useState<Tab>("Today");
  const [kind, setKind] = useState<Kind>("prioritization");
  return <>
    <main className="app">
      {tab === "Today" && <Today goPractice={(k) => { setKind(k); setTab("Practice"); }} />}
      {tab === "Practice" && <Practice kind={kind} goToday={() => setTab("Today")} />}
      {tab === "Skills" && <Skills />}
      {out && <p style={{ textAlign: "center" }}><button className="btn" onClick={out}>Sign out</button></p>}
      {tab === "Interview" && <Soon name="Interview week" note="Countdown, readiness gauge, mock interview. See mock-up screens 6 and 7." />}
    </main>
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => <button key={t} className="tab" aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}{t === tab && <Squiggle />}</button>)}
    </nav>
  </>;
}
