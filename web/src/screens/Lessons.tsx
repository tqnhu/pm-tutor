import { useEffect, useState } from "react";
import { getSkills } from "../api";
import { Label } from "../components/ui";
import useIsDesktop from "../layout/useIsDesktop";
import { GLOSSARY, LESSONS, lessonById, WEAK_MASTERY, type Lesson } from "../lessons";
import LessonBody from "../lessons/LessonBody";
import { LessonOverlay } from "../lessons/LessonLink";

const AREAS = [...new Set(LESSONS.map((l) => l.area))];
const SKILL_COUNT = LESSONS.reduce((n, l) => n + l.skills.length, 0);

/** The library: every lesson by skill, and an A–Z of framework names. Desktop shows the list beside the lesson. */
export default function Lessons({ onBack }: { onBack: () => void }) {
  const desktop = useIsDesktop();
  const [view, setView] = useState<"skill" | "glossary">("skill");
  const [picked, setPicked] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [over, setOver] = useState<Lesson | null>(null); // a lesson opened from the glossary
  const [weak, setWeak] = useState<Set<string>>(new Set());
  useEffect(() => { // the marks are a help, not needed to read: a failed request just leaves them off
    getSkills().then((skills) => setWeak(new Set(skills.filter((s) => s.evidence > 0 && s.mastery < WEAK_MASTERY).map((s) => s.id))), () => {});
  }, []);
  const show = (id: string | null) => { setPicked(id); window.scrollTo?.(0, 0); };
  const current = lessonById(picked ?? "") ?? LESSONS[0];
  if (!desktop && picked) return <>
    <button type="button" className="link back" onClick={() => show(null)}>&larr; Lessons</button>
    <LessonBody lesson={current} />
  </>;

  const terms = GLOSSARY.filter((t) => t.name.toLowerCase().includes(query.trim().toLowerCase()));
  const list = <div className="lessonlist">
    {AREAS.map((area) => <section key={area} aria-label={area} className="stack" style={{ gap: 8 }}><Label>{area}</Label>
      <ul>{LESSONS.filter((l) => l.area === area).map((l) => <li key={l.id}>
        <button type="button" className="lessonrow" aria-current={desktop && l.id === current.id ? "true" : undefined} onClick={() => show(l.id)}>
          <b className="serif">{l.title}</b><span>{l.skills.length} skill{l.skills.length === 1 ? "" : "s"}</span>
          {l.skills.some((s) => weak.has(s.id)) && <span className="dot">A weak skill of yours</span>}
        </button></li>)}</ul></section>)}
  </div>;
  return <>
    {!desktop && <button type="button" className="link back" onClick={onBack}>&larr; Practice</button>}
    <div><h1>Lessons</h1><p className="aside">Short lessons on the method behind each skill. {LESSONS.length} lessons, {SKILL_COUNT} skills.</p></div>
    <div className="views" role="group" aria-label="Show">
      {([["skill", "By skill"], ["glossary", "Glossary A–Z"]] as const).map(([id, label]) =>
        <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>)}
    </div>
    {view === "skill"
      ? desktop ? <div className="library">{list}<article className="sheet" aria-label={current.title}><LessonBody lesson={current} /></article></div> : list
      : <>
        <label className="field find"><Label>Find a framework</Label><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="RICE, north-star, STAR" /></label>
        {terms.length === 0 && <p className="aside" role="status" style={{ margin: 0 }}>No framework by that name.</p>}
        <ul className="glossary">{terms.map((t) => { const l = t.lesson ? lessonById(t.lesson) : undefined; return <li key={t.name} className="plate">
          <h2>{t.name}</h2><p>{t.definition}</p>
          {l ? <button type="button" className="lessonlink" onClick={() => setOver(l)}>Lesson: {l.title} <span aria-hidden="true">&rarr;</span></button>
            : <span className="aside" style={{ margin: 0, fontSize: 13 }}>Definition only</span>}
        </li>; })}</ul>
      </>}
    {over && <LessonOverlay lesson={over} back="Back to glossary" onClose={() => setOver(null)} />}
  </>;
}
