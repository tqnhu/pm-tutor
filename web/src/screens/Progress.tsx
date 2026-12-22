import { useEffect, useState } from "react";
import { getProgress, getToday, PracticeKind, Progress as Data, Today } from "../api";
import { Bar, Label, Link } from "../components/ui";
import { ago, nextReview, pickLine } from "../lib";
import { useOnReturn } from "../sync";

export default function Progress({ goPractice, goInterview }: { goPractice: (kind: PracticeKind) => void; goInterview: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [today, setToday] = useState<Today | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    getProgress().then(setData).catch((e) => setErr(String(e.message)));
    getToday().then(setToday).catch(() => {});
  }, []);
  useOnReturn(() => { getProgress().then(setData, () => {}); getToday().then(setToday, () => {}); });
  if (err) return <p className="err">Could not load progress: {err}</p>;
  if (!data) return <p className="aside">Loading…</p>;
  const groups = [...new Set(data.skills.map((s) => s.group))];
  const visible = (g: string) => data.skills.filter((s) => s.group === g && (!s.interview_only || today?.has_goal || s.evidence > 0));
  const pick = today?.pick;
  return <>
    <div><h1>Your progress</h1><p className="aside">Mastery is estimated from graded answers. Skills you have not practised for a while come back for review.</p></div>
    <div className="split" style={{ alignItems: "stretch", gap: 20 }}>
      <div className="stats" style={{ flex: "1 1 520px" }}>
        <div className="sheet stat"><b>{data.sessions_30d}</b><span>session{data.sessions_30d === 1 ? "" : "s"} in the last 30 days</span></div>
        <div className="sheet stat"><b>{data.due.length}</b><span>skill{data.due.length === 1 ? "" : "s"} due for review</span></div>
        <div className="sheet stat"><b style={{ fontSize: data.strongest ? 24 : undefined }}>{data.strongest ? data.strongest.name : "None yet"}</b><span>{data.strongest ? `your strongest skill, at ${data.strongest.mastery}%` : "practise a case to find out"}</span></div>
      </div>
      {pick && <section className="sticker stack today-pick" style={{ flex: "1 1 340px", gap: 10 }} aria-label="Today's 10 minutes">
        <Label>Today&#8217;s 10 minutes</Label>
        <h2>{pick.name}</h2>
        <p className="aside" style={{ margin: 0, fontSize: 15 }}>{pickLine(pick)} One short case.</p>
        <div className="actions"><button className="btn inline" onClick={() => (pick.kind === "mock" ? goInterview() : goPractice(pick.kind))}>Start</button></div>
      </section>}
    </div>
    <div className="groups">
      {groups.map((g) => <section key={g} aria-label={g}>
        <div className="rule" style={{ marginBottom: 14 }}><Label>{g}</Label></div>
        <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 12 }}>
          {visible(g).map((s) => <li className={"plate skill" + (s.evidence > 0 ? "" : " unmeasured")} key={s.id}>
            <div className="top"><span className="serif">{s.name}</span>{s.evidence > 0 ? <b>{s.mastery}%</b> : <span className="notmeasured">Not measured yet</span>}</div>
            <Bar pct={s.evidence > 0 ? s.mastery : 0} />
            <div className="meta">{s.due && <span className="dot">Due now</span>}<span>{s.evidence > 0 ? [`${ago(s.last_practiced)}.`, nextReview(s)].filter(Boolean).join(" ") : "Not practised yet."}</span></div>
          </li>)}
          {g === "Interview preparation" && visible(g).length === 0 && <li className="aside" style={{ margin: 0 }}>These appear once you set an interview goal. <Link onClick={goInterview}>Set a goal</Link></li>}
        </ul>
      </section>)}
    </div>
    {!!data.gains?.length && <section className="plate stack" style={{ padding: "20px 24px", gap: 4, maxWidth: 820 }} aria-labelledby="gains">
      <h2 id="gains" style={{ fontSize: 24 }}>Your biggest gains</h2>
      <p className="aside" style={{ margin: "0 0 4px", fontSize: 15 }}>First score to latest score on the same skill, from cases you retook.</p>
      {data.gains.map((g) => <div key={g.skill} className="gain"><span className="serif" style={{ flex: 1, fontSize: 18 }}>{g.name}</span>
        <span className="aside" style={{ margin: 0 }}>{g.first} &rarr; {g.latest}</span><b className={g.delta > 0 ? "up" : "same"}>{g.delta > 0 ? `+${g.delta}` : g.delta < 0 ? `\u2212${-g.delta}` : "0"}</b></div>)}
      <p className="aside" style={{ fontSize: 14, margin: "8px 0 0" }}>Retakes are not counted in the mastery bars above.</p>
    </section>}
  </>;
}
