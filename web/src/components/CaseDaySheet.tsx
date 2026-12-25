import { useState } from "react";
import { JOB_AREAS, PracticeKind } from "../api";
import { fmtDate, PlanDay } from "../lib";
import { hasDraft } from "../screens/Practice";
import { hasSavedPushback } from "../screens/Mock";
import { Label } from "./ui";

/** How to start the case behind a plan day. Nothing: continue the one already in progress. */
export type CaseRequest = { personal?: boolean; ready?: boolean };
type Props = { day: PlanDay & { practice: PracticeKind }; topics: string[]; onStart: (request?: CaseRequest) => void; onClose: () => void };

/** A plan day taken from the job ad: a case written for that job, or one that is ready now. */
export default function CaseDaySheet({ day, topics, onStart, onClose }: Props) {
  const kind = day.practice, talk = kind === "pushback";
  const [unfinished] = useState(() => (talk ? hasSavedPushback() : hasDraft(kind)));
  const noun = talk ? "exercise" : "case";
  return <div className="sheetwrap daywrap" onClick={onClose} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
    <div className="leave daysheet" role="dialog" aria-modal="true" aria-labelledby="cd" onClick={(e) => e.stopPropagation()}>
      <div className="cardhead"><Label>{fmtDate(day.date)}{day.today ? " · today" : ""} · in the job ad</Label><button type="button" className="link" onClick={onClose}>Close</button></div>
      <h2 id="cd" style={{ fontSize: 26, margin: 0 }}>{day.label}</h2>
      {unfinished && <>
        <p style={{ margin: 0 }}>You have an unfinished {JOB_AREAS[day.area!].name.toLowerCase()} {noun}. A new one replaces it and its draft.</p>
        <button type="button" className="btn" onClick={() => onStart()}>Continue it</button>
      </>}
      <p className="aside" style={{ margin: 0 }}>Written for your job{topics.length ? `, around ${topics.join(", ")}` : ""}. It takes a little while and uses one of today's new cases.</p>
      <button type="button" className={unfinished ? "btn2" : "btn"} autoFocus={!unfinished} onClick={() => onStart({ personal: true })}>{talk ? "Write my exercise" : "Write my case"}</button>
      <p className="aside" style={{ margin: 0 }}>{talk ? "A general exercise, not about this job." : "A checked case on the same skills. Opens at once, not about this job."}</p>
      <button type="button" className="btn2" onClick={() => onStart(talk ? { personal: false } : { ready: true })}>{talk ? "A general one" : "Use a ready-made case"}</button>
    </div>
  </div>;
}
