import { useState } from "react";
import Skills from "./screens/Skills";
import Soon from "./screens/Soon";
import Today from "./screens/Today";
import { Squiggle } from "./components/ui";

const TABS = ["Today", "Practice", "Skills", "Interview"] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const [tab, setTab] = useState<Tab>("Today");
  return <>
    <main className="app">
      {tab === "Today" && <Today goPractice={() => setTab("Practice")} />}
      {tab === "Practice" && <Soon name="Practice case" note="Case, private notes, ask a question, timer, save draft and submit. See the Butter Hatch mock-up, screen 2." />}
      {tab === "Skills" && <Skills />}
      {tab === "Interview" && <Soon name="Interview week" note="Countdown, readiness gauge, mock interview. See mock-up screens 6 and 7." />}
    </main>
    <nav className="tabbar" aria-label="Main">
      {TABS.map((t) => <button key={t} className="tab" aria-current={t === tab ? "page" : undefined} onClick={() => setTab(t)}>{t}{t === tab && <Squiggle />}</button>)}
    </nav>
  </>;
}
