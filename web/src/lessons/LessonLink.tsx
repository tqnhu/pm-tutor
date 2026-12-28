import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import LessonBody, { PractiseContext } from "./LessonBody";
import { lessonForSkill, type Lesson } from ".";

/** A lesson over the current screen, so closing it returns to exactly what was there. */
export function LessonOverlay({ lesson, back, onClose }: { lesson: Lesson; back: string; onClose: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const practise = useContext(PractiseContext);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    button.current?.focus();
    return () => before?.focus?.();
  }, []);
  return createPortal(<div className="lessonwrap" onClick={onClose}>
    <div className="lessonpanel" role="dialog" aria-modal="true" aria-label={`Lesson: ${lesson.title}`} onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
      <button ref={button} type="button" className="link backlink" onClick={onClose}>&larr; {back}</button>
      <PractiseContext.Provider value={practise && ((kind) => { onClose(); practise(kind); })}><LessonBody lesson={lesson} /></PractiseContext.Provider>
    </div>
  </div>, document.body);
}

/** "Lesson: RICE scoring", for a skill. Nothing when no lesson teaches it. */
export default function LessonLink({ skill, prefix = "Lesson" }: { skill: string; prefix?: string }) {
  const [open, setOpen] = useState(false);
  const lesson = lessonForSkill(skill);
  if (!lesson) return null;
  return <>
    <button type="button" className="lessonlink" onClick={() => setOpen(true)}>{prefix}: {lesson.title} <span aria-hidden="true">&rarr;</span></button>
    {open && <LessonOverlay lesson={lesson} back="Back to feedback" onClose={() => setOpen(false)} />}
  </>;
}
