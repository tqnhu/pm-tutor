import { useEffect, useState } from "react";
import { getToday, Kind, Today as TodayData } from "../api";
import { Label, Link } from "../components/ui";

export default function Today({ goPractice, goSkills }: { goPractice: (kind: Kind) => void; goSkills: () => void }) {
  const [data, setData] = useState<TodayData | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { getToday().then(setData).catch((e) => setErr(String(e.message))); }, []);
  if (err) return <p className="err">Could not load today: {err}. Is the API running on port 8000?</p>;
  if (!data) return <p className="aside">Loading…</p>;
  const { pick, due } = data;
  return <div className="split" style={{ alignItems: "center", gap: 40 }}>
    <section className="sticker hero stack" style={{ flex: "1 1 460px" }} aria-labelledby="td">
      <Label>Today&#8217;s 10 minutes</Label>
      <h1 id="td">Ready for a short case on {pick.name.toLowerCase()}?</h1>
      <p className="aside" style={{ margin: 0 }}>{pick.due ? "Due now, and your" : "Your"} lowest skill at {pick.mastery}%. One case, then feedback you can use.</p>
      <div className="actions"><button className="btn inline" onClick={() => goPractice(pick.id.startsWith("disc.") ? "interview" : "prioritization")}>Start practice</button><Link>Not today</Link></div>
    </section>
    <div className="side stack" style={{ flex: "1 1 340px", gap: 14 }}>
      <div className="sheet"><Label>Due for review</Label>
        <div className="serif" style={{ fontSize: 34, marginTop: 4 }}>{due.length} skill{due.length === 1 ? "" : "s"}</div>
        {due.length > 0 && <ul style={{ margin: "8px 0 0", padding: 0, listStyle: "none" }}>{due.slice(0, 4).map((d) => <li key={d.id} className="dot" style={{ display: "flex", margin: "4px 0" }}>{d.name}</li>)}</ul>}
        <p className="aside" style={{ fontSize: 15, marginTop: 8 }}>Reviews are scheduled by how well you know each skill.</p>
        <Link onClick={goSkills}>See all skills</Link>
      </div>
    </div>
  </div>;
}
