import { useEffect, useState } from "react";
import { getSkills, Skill } from "../api";
import { Bar, Pill, Title } from "../components/ui";

export default function Skills() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { getSkills().then(setSkills).catch((e) => setErr(String(e.message))); }, []);
  if (err) return <p className="err">Could not load skills: {err}</p>;
  const groups = [...new Set(skills.map((s) => s.group))];
  const due = skills.filter((s) => s.due).length;
  return <>
    <Title title="Your skills" sub={due ? `${due} due for review.` : "Nothing is due for review."} />
    <div className="sheet">
      {groups.map((g) => <div key={g}><h2>{g}</h2>
        {skills.filter((s) => s.group === g).map((s) => <div className="row" key={s.id}>
          <div><span>{s.name}</span><span style={{ display: "flex", gap: 8, alignItems: "center" }}>{s.due && <Pill>Due</Pill>}<b className="serif">{s.mastery}%</b></span></div>
          <Bar pct={s.mastery} />
        </div>)}
      </div>)}
    </div>
  </>;
}
