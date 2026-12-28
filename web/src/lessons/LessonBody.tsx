import { createContext, useContext } from "react";
import { Label } from "../components/ui";
import type { Lesson } from ".";

/** Opens an exercise from a lesson. Null where there is nowhere to go, such as the sample answer's feedback. */
export const PractiseContext = createContext<((kind: Lesson["practise"]) => void) | null>(null);
const PRACTISE: Record<Lesson["practise"], string> = {
  prioritization: "Practise prioritization", interview: "Practise a customer interview", strategy: "Practise strategy",
  prd: "Practise writing a PRD", critique: "Practise spotting the flaw", metrics: "Practise metrics",
  experiment: "Practise reading an experiment", pushback: "Practise pushback", mock: "Go to mock interviews",
};

/** One lesson. It is fixed text: it never sees a case or an answer key. */
export default function LessonBody({ lesson }: { lesson: Lesson }) {
  const practise = useContext(PractiseContext);
  return <div className="lesson">
    <div className="stack" style={{ gap: 6 }}>
      <Label>{lesson.area} · {lesson.minutes} min read</Label>
      <h1>{lesson.title}</h1>
      <p className="aside" style={{ margin: 0 }}>{lesson.tagline}</p>
    </div>
    <ol className="steps">{lesson.steps.map((s, i) => <li key={s.name}><span className="n" aria-hidden="true">{i + 1}</span><span><b className="serif">{s.name}.</b> {s.text}</span></li>)}</ol>
    {lesson.formula && <p className="plate formula serif">{lesson.formula}</p>}
    <div className="stack" style={{ gap: 6 }}><Label>Example · a public library app</Label>{lesson.example.map((p) => <p key={p}>{p}</p>)}</div>
    {lesson.skills.map((s) => <div key={s.id} className="stack" style={{ gap: 6 }}><Label>Skill: {s.name}</Label>
      <div className="weakstrong"><p><b>Weak:</b> {s.weak}</p><p><b>Strong:</b> {s.strong}</p></div></div>)}
    <p><b className="serif">Watch out:</b> {lesson.watch}</p>
    {lesson.source && <p className="aside" style={{ margin: 0, fontSize: 13 }}>{lesson.source}</p>}
    {practise && <div><button type="button" className="btn inline" onClick={() => practise(lesson.practise)}>{PRACTISE[lesson.practise]}</button></div>}
  </div>;
}
