import { useState } from "react";
import Compare, { CompareEntry, COMPARABLE } from "./Compare";
import FeedbackFooter from "./FeedbackFooter";
import ReportLink from "../components/Report";
import LessonLink from "../lessons/LessonLink";
import { WEAK_SCORE } from "../lessons";
import useIsDesktop from "../layout/useIsDesktop";
import FeedbackDesktop from "../layout/desktop/Feedback";
import FeedbackPhone from "../layout/phone/Feedback";
import { ExpMetric, Item, Result } from "../api";
import { ExperimentKey } from "../components/Experiment";
import { Bar, Label, Num, Pencil, Pill } from "../components/ui";
import { Marked } from "./Mock";
import { KIND_NAME } from "./Written";
import { clockText } from "../timer";
import { scoreHeadline } from "../lib";

export type TimeUsed = { secs: number; suggestedMin: number; stopped: boolean };
const timeLine = (t: TimeUsed) => {
  const over = t.secs - t.suggestedMin * 60;
  return t.stopped ? { over: true, text: <>Time <b>{clockText(t.secs)}+</b> · the timer stopped at 30 min</> }
    : over > 0 ? { over: true, text: <>Time <b>{clockText(t.secs)}</b> · {clockText(over)} over the {t.suggestedMin} min suggested</> }
    : { over: false, text: <>Time <b>{clockText(t.secs)}</b> of {t.suggestedMin} min suggested</> };
};

export default function Feedback({ result, items, metrics, time, answer, onNext, onDone, onRevise, revising, reviseErr }: { result: Result; answer?: string; items: Item[]; metrics?: ExpMetric[]; time?: TimeUsed | null; onNext: () => void; onDone: () => void; onRevise?: () => void; revising?: boolean; reviseErr?: string }) {
  const desktop = useIsDesktop();
  const [comparing, setComparing] = useState(false);
  const gradeId = result.grade_id && COMPARABLE.includes(result.type) ? result.grade_id : undefined;
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const k = result.answer_key;
  const list = (title: string, xs?: string[]) => xs && xs.length > 0 && <div className="stack" style={{ gap: 4 }}><b style={{ fontSize: 14 }}>{title}</b>
    <ul style={{ margin: 0, paddingLeft: 20, fontSize: 15, color: "var(--color-secondary)" }}>{xs.map((x) => <li key={x}>{x}</li>)}</ul></div>;
  const weakest = [...result.scores].sort((a, b) => a.score - b.score)[0];
  const rev = result.revision, again = rev || result.retake; // neither moves mastery, so no mastery bar
  /** How far a revised score moved, beside the score itself. Nothing when it did not move. */
  const delta = (s: Result["scores"][number]) => {
    const was = rev?.before[s.skill], d = was === undefined ? 0 : s.score - was;
    return d !== 0 && <span className={`dl2 ${d > 0 ? "up" : "same"}`}>{d > 0 ? `+${d}` : `−${-d}`}</span>;
  };
  const mastery = (s: Result["scores"][number]) => rev ? null : result.retake
    ? <div className="mastery"><span>Last try {result.retake.previous[s.skill] ?? "–"}</span></div>
    : <div className="mastery"><span>{s.first ? "First graded answer" : `Mastery ${s.before}%`}</span><span aria-hidden="true">&rarr;</span><b>{s.after}%</b></div>;
  const slots = {
    top: <><div className="fbtop mockfbtop pushfbtop">{!desktop && <button type="button" className="link backlink" onClick={onDone}>&larr; Practice</button>}<Pill live>{KIND_NAME[result.type]}{rev ? " · revision" : result.retake ? ` · attempt ${result.retake.attempt_no}` : ""}</Pill></div>
      {result.retake && <div className="stack" style={{ gap: 8 }}>
        <Label>Attempt {result.retake.attempt_no} of this case</Label>
        <p className="note3" role="note">Retakes do not change your mastery or review dates. Only new cases count.</p>
      </div>}</>,
    hero: <section className="sheet hero stack" aria-labelledby="fb">
          <h1 id="fb" style={{ fontSize: 26, lineHeight: 1.3 }}>{scoreHeadline(result.scores)}</h1>
          {time && <p className={`timeline${timeLine(time).over ? " over" : ""}`}>{timeLine(time).text}</p>}
          <p className="lead" style={{ whiteSpace: "pre-wrap" }}>{result.feedback}</p>
          {!!result.coach_asks && <p className="aside" style={{ margin: 0, fontSize: 14 }}>You asked the coach {result.coach_asks} time{result.coach_asks === 1 ? "" : "s"} on this case.</p>}
        </section>,
    answers: <>{answer && answer.trim() && <section className="answerfold stack" aria-label="Your answer" style={{ gap: 0 }}><div className="answerhead"><Label>Your answer</Label>
            {onRevise && result.type !== "interview" && <button type="button" className="ibtn revbtn" aria-label="Revise this answer" title="Revise this answer" disabled={revising} onClick={onRevise}><Pencil /></button>}</div>
          {reviseErr && <p className="err" role="alert" style={{ margin: 0 }}>{reviseErr}</p>}
          <details open><summary><span className="qtext">{result.type === "prioritization" ? "Your picks and reasons" : result.type === "interview" ? "Your summary" : "What you wrote"}</span></summary><div className="ans"><Marked text={answer} quotes={result.scores.map((s) => s.quote)} /></div></details>
          <p className="aside" style={{ margin: "10px 0 0", fontSize: 14 }}>The numbered marks show which words earned which score.</p></section>}
          {gradeId && <CompareEntry onOpen={() => { setComparing(true); window.scrollTo?.(0, 0); }} />}</>,
    extra: <section className="sheet stack answerkey" aria-label="The answer key">
          <h2 style={{ fontSize: 22 }}>The answer key</h2>
          {k.top3
            ? <><div className="serif" style={{ fontSize: 20 }}>{k.top3.map((id, i) => `${i + 1}. ${name(id)}`).join("  ·  ")}</div>
                <p style={{ margin: 0, fontSize: 15, color: "var(--color-secondary)" }}>{k.rationale}</p></>
            : k.underlying_problem
              ? <><div className="serif" style={{ fontSize: 20 }}>{k.underlying_problem}</div>
                  <p style={{ margin: 0, fontSize: 15, color: "var(--color-secondary)" }}>They asked for: {k.stated_request}</p></>
              : k.flaws
                ? <>{k.flaws.map((f) => <div key={f.flaw} className="stack" style={{ gap: 2 }}><div className="serif" style={{ fontSize: 18 }}>{f.flaw}</div>
                      <p style={{ margin: 0, fontSize: 15, color: "var(--color-secondary)" }}>{f.why}</p></div>)}
                    {list("Ways to fix it", k.fix_ideas)}</>
                : <>{k.decision && <ExperimentKey k={k} metrics={metrics ?? []} />}{list("What a strong answer contains", k.strong_points)}{list("Common weak answers", k.pitfalls)}</>}
        </section>,
    footer: <FeedbackFooter unit="case" weakest={weakest} onAgain={onNext} onBack={onDone}
      report={result.grade_id && <ReportLink at={{ grade_id: result.grade_id }} targets={["feedback", "case"]} label="Report a problem with this" />} />,
  };
  if (comparing && gradeId) return <Compare gradeId={gradeId} backLabel="Feedback" onBack={() => setComparing(false)}
    actions={<>{onRevise && result.type !== "interview" && <button type="button" className="btn2" disabled={revising} onClick={onRevise}>Revise</button>}
      <button type="button" className="btn inline" onClick={onNext}>Another case</button></>} />;
  if (desktop) return <FeedbackDesktop {...slots} cards={result.scores.map((s, i) => <section className="plate score" key={s.skill} aria-label={s.name}>
          <div className="head"><h3><span style={{ color: "var(--color-green)" }}>{i + 1}</span>&nbsp; {s.name}</h3>
            <span style={{ display: "flex", gap: 10, alignItems: "baseline" }}>{delta(s)}<span className="big" aria-label={`Score ${s.score} out of 5`}>{s.score}<small> of 5</small></span></span></div>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</p>
          <q>{s.quote}</q>
          {!again && <Bar pct={s.after} />}
          {s.score <= WEAK_SCORE && <LessonLink skill={s.skill} />}
          {rev ? null : result.retake
            ? <div className="mastery"><span>Last try {result.retake.previous[s.skill] ?? "–"}</span></div>
            : <div className="mastery"><span>{s.first ? "First graded answer" : `Mastery ${s.before}%`}</span><span aria-hidden="true">&rarr;</span><b>{s.after}%</b><span style={{ flex: 1 }} /><span className="aside" style={{ margin: 0, fontSize: 14 }}>Next review in {s.next_review_in_days} day{s.next_review_in_days === 1 ? "" : "s"}</span></div>}
        </section>)} />;
  return <FeedbackPhone {...slots} summary={<section className="scoreover" aria-label="Your scores"><Label>Your scores</Label>
          {result.scores.map((s, i) => <details key={s.skill} className="srow"><summary><div className="top"><span className="serif"><Num n={i + 1} /> {s.name}</span><span style={{ display: "flex", gap: 10, alignItems: "baseline" }}>{delta(s)}<b className="serif" aria-label={`Score ${s.score} out of 5`}>{s.score}<small> of 5</small></b></span></div>{!again && <Bar pct={s.after} />}</summary>
            <div className="sbody stack" style={{ gap: 8 }}><p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</p><q>{s.quote}</q>{mastery(s)}{s.score <= WEAK_SCORE && <LessonLink skill={s.skill} />}</div></details>)}
        </section>} />;
}
