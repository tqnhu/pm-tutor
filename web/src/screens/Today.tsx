import { useEffect, useState } from "react";
import { getToday, Kind, Today as TodayData } from "../api";
import { Link, Title } from "../components/ui";

export default function Today({ goPractice }: { goPractice: (kind: Kind) => void }) {
  const [data, setData] = useState<TodayData | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { getToday().then(setData).catch((e) => setErr(String(e.message))); }, []);
  if (err) return <p className="err">Could not load today: {err}. Is the API running on port 8000?</p>;
  if (!data) return <p className="aside">Loading…</p>;
  const { pick, due } = data;
  return <>
    <Title title="Good morning" sub={due.length ? `${due.length} skill${due.length > 1 ? "s" : ""} due for review.` : "Nothing is due. Pick up where you left off."} />
    <div className="sticker stack">
      <div className="label">Today&#8217;s 10 minutes</div>
      <div className="serif" style={{ fontSize: 26, lineHeight: 1.2 }}>Ready for a short case on {pick.name.toLowerCase()}?</div>
      <p className="aside" style={{ fontSize: 16, margin: 0 }}>{pick.due ? "Due now, and your" : "Your"} lowest skill at {pick.mastery}%. One case, then feedback you can use.</p>
      <button className="btn" onClick={() => goPractice(pick.id.startsWith("disc.") ? "interview" : "prioritization")}>Start practice</button>
      <div style={{ textAlign: "center" }}><Link>Not today</Link></div>
    </div>
  </>;
}
