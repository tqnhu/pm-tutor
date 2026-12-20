import { useEffect, useState } from "react";
import Interview from "./screens/Interview";
import Practice from "./screens/Practice";
import Skills from "./screens/Skills";
import Today from "./screens/Today";
import { setLearner, type Kind } from "./api";
import { authEnabled, signInWithGoogle, signOutNow, watchSession, type Session } from "./auth";
import { Logo, Squiggle } from "./components/ui";

const TABS = ["Today", "Practice", "Skills", "Interview prep"] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const [session, setSession] = useState<Session | undefined>(undefined); // undefined = still checking
  useEffect(() => watchSession((s) => { if (s) setLearner(s.uid); setSession(s); }), []);
  if (session === undefined) return <main className="app"><p className="aside">Loading…</p></main>;
  if (session === null) return <SignIn />;
  return <Signed name={session.name} out={authEnabled ? signOutNow : null} />;
}

function SignIn() {
  const [err, setErr] = useState("");
  return <>
    <header className="topbar"><Logo /></header>
    <main className="app" style={{ gap: 56 }}>
      <div style={{ paddingBottom: 0 }} className="mobile-only"><Logo /></div>
      <section className="landing" aria-labelledby="h">
        <div>
          <h1 id="h">Practise product management on <span className="wavy">real cases</span></h1>
          <p className="lead" style={{ marginBottom: 28, fontSize: 19 }}>Work a case, then get scored on your own words.</p>
          <div className="actions"><button className="btn inline" onClick={() => signInWithGoogle().catch((e) => setErr(String(e.message || e)))}>Continue with Google</button></div>
          <p className="aside" style={{ fontSize: 15 }}>Your practice is saved to your Google account, nothing else.</p>
          {err && <p className="err" role="alert">{err}</p>}
        </div>
      </section>
      <section aria-labelledby="how"><h2 id="how" style={{ marginBottom: 22, fontSize: 28 }}>How it works</h2>
        <ol className="how">
          <li><span className="n">1</span><div><h3>Practise</h3><div className="aside" style={{ fontSize: 15, margin: 0, fontStyle: "normal", fontFamily: "var(--font-sans)" }}>Cases and customer interviews.</div></div></li>
          <li><span className="n">2</span><div><h3>See why you scored</h3><div className="aside" style={{ fontSize: 15, margin: 0, fontStyle: "normal", fontFamily: "var(--font-sans)" }}>Every score quotes the words you wrote.</div></div></li>
          <li><span className="n">3</span><div><h3>Come back when it is due</h3><div className="aside" style={{ fontSize: 15, margin: 0, fontStyle: "normal", fontFamily: "var(--font-sans)" }}>Reviews are scheduled by how well you know each skill.</div></div></li>
        </ol>
      </section>
    </main>
  </>;
}

function Signed({ name, out }: { name: string; out: (() => Promise<void>) | null }) {
  const [tab, setTab] = useState<Tab>("Today");
  const [kind, setKind] = useState<Kind>("prioritization");
  const initial = (name.trim()[0] || "S").toUpperCase();
  return <>
    <header className="topbar">
      <Logo onClick={() => setTab("Today")} />
      <nav className="topnav" aria-label="Main">
        {TABS.map((t) => <button key={t} aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      <div className="who">{out && <button className="link" onClick={out}>Sign out</button>}<span className="avatar" aria-hidden="true">{initial}</span></div>
    </header>
    <main className="app">
      {tab === "Today" && <Today goPractice={(k) => { setKind(k); setTab("Practice"); }} goSkills={() => setTab("Skills")} />}
      {tab === "Practice" && <Practice kind={kind} goToday={() => setTab("Today")} />}
      {tab === "Skills" && <Skills />}
      {tab === "Interview prep" && <Interview />}
      {out && <p className="mobile-only" style={{ textAlign: "center" }}><button className="link" onClick={out}>Sign out</button></p>}
    </main>
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => <button key={t} className="tab" aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t === "Interview prep" ? "Interview" : t}{t === tab && <Squiggle />}</button>)}
    </nav>
  </>;
}
