import { useEffect, useState } from "react";
import { getSkills, Skill } from "../api";
import { Bar, Label, Title } from "../components/ui";

export default function Skills() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [err, setErr] = useState("");
  useEffect(() => { getSkills().then(setSkills).catch((e) => setErr(String(e.message))); }, []);
  if (err) return <p className="err">Could not load skills: {err}</p>;
  const groups = [...new Set(skills.map((s) => s.group))];
  const due = skills.filter((s) => s.due).length;
  return <>
    <Title title="Your skills" sub={due ? `${due} due for review. The bar shows mastery; a dot marks a review that is due.` : "Nothing is due for review."} />
    <div className="groups">
      {groups.map((g) => <section key={g} aria-label={g}>
        <div className="rule" style={{ marginBottom: 14 }}><Label>{g}</Label></div>
        <ul className="stack" style={{ listStyle: "none", margin: 0, padding: 0, gap: 12 }}>
          {skills.filter((s) => s.group === g).map((s) => <li className="plate skill" key={s.id}>
            <div className="top"><span className="serif">{s.name}</span><b>{s.mastery}%</b></div>
            <Bar pct={s.mastery} />
            {s.due && <span className="dot">due now</span>}
          </li>)}
        </ul>
      </section>)}
    </div>
  </>;
}
