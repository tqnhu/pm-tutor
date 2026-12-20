import { useEffect, useState } from "react";
import { getSkills, getToday, Skill } from "../api";
import { Bar, Label } from "../components/ui";

/** Interview prep. Readiness is real (the four interview skills). The countdown, plan and mock
 * interview need goal setup and a mock-interview endpoint, which the web app does not have yet. */
export default function Interview() {
  const [skills, setSkills] = useState<Skill[] | null>(null);
  const [hasGoal, setHasGoal] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    getSkills().then((s) => setSkills(s.filter((x) => x.interview_only))).catch((e) => setErr(String(e.message)));
    getToday().then((t) => setHasGoal(t.has_goal)).catch(() => {});
  }, []);
  if (err) return <p className="err">Could not load interview prep: {err}</p>;
  if (!skills) return <p className="aside">Loading…</p>;
  const weakest = [...skills].sort((a, b) => a.mastery - b.mastery);
  return <>
    <div className="split" style={{ alignItems: "stretch", gap: 36 }}>
      <section className="sticker hero stack" style={{ flex: "1 1 440px" }} aria-labelledby="iv">
        <Label>Interview preparation</Label>
        <h1 id="iv">{hasGoal ? "Your interview goal is set" : "No interview date yet"}</h1>
        <p className="aside" style={{ margin: 0 }}>{hasGoal ? "Practice will lean on interview skills as the date gets close." : "A date and role will unlock a countdown and a plan. Goal setup is the next piece to build."}</p>
      </section>
      {weakest.length > 0 && <section className="sheet stack" style={{ flex: "1 1 380px", justifyContent: "center" }} aria-labelledby="tn">
        <Label>Your weakest interview skill</Label>
        <h2 id="tn" style={{ fontSize: 30, lineHeight: 1.2 }}>{weakest[0].name}</h2>
        <p className="aside" style={{ margin: 0 }}>At {weakest[0].mastery}%. Mock interviews run in the tutor chat for now, not on this page.</p>
      </section>}
    </div>
    <section className="sheet" aria-labelledby="rd" style={{ maxWidth: 620 }}>
      <h2 id="rd" style={{ fontSize: 26 }}>Readiness: weakest first</h2>
      <p className="aside" style={{ margin: "4px 0 18px", fontSize: 15 }}>Mastery of the interview skills.</p>
      <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 16 }}>
        {weakest.map((s) => <li key={s.id} className="stack" style={{ gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}><span className="serif" style={{ fontSize: 17 }}>{s.name}</span><b className="serif" style={{ fontSize: 20 }}>{s.mastery}%</b></div>
          <Bar pct={s.mastery} />{s.due && <span className="dot">due now</span>}
        </li>)}
      </ul>
    </section>
  </>;
}
