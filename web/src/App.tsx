import { useState } from "react";
import Practice from "./screens/Practice";
import Skills from "./screens/Skills";
import Soon from "./screens/Soon";
import Today from "./screens/Today";
import type { Kind } from "./api";
import { Squiggle } from "./components/ui";

const TABS = ["Today", "Practice", "Skills", "Interview"] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const [tab, setTab] = useState<Tab>("Today");
  const [kind, setKind] = useState<Kind>("prioritization");
  return <>
    <main className="app">
      {tab === "Today" && <Today goPractice={(k) => { setKind(k); setTab("Practice"); }} />}
      {tab === "Practice" && <Practice kind={kind} goToday={() => setTab("Today")} />}
      {tab === "Skills" && <Skills />}
      {tab === "Interview" && <Soon name="Interview week" note="Countdown, readiness gauge, mock interview. See mock-up screens 6 and 7." />}
    </main>
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => <button key={t} className="tab" aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}{t === tab && <Squiggle />}</button>)}
    </nav>
  </>;
}
