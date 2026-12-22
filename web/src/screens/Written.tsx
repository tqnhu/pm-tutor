import type { ReactNode } from "react";
import { Case, Kind } from "../api";
import { Label, TaskCard } from "../components/ui";

export const PRD_FIELDS = [
  { key: "problem", label: "Problem", rows: 3, hint: "Who has it, what happens today, how you know." },
  { key: "goal", label: "Goal and success measure", rows: 2, hint: "What should change, by how much, by when." },
  { key: "nongoals", label: "Non-goals", rows: 2, hint: "What this version will not do, and why." },
  { key: "solution", label: "Proposed solution", rows: 3, hint: "What you would build first." },
] as const;
const MAX_PART = 900;
export const MIN_PART = 10;

/** The four PRD boxes joined into the single answer the grader reads. */
export const prdAnswer = (parts: string[]) =>
  PRD_FIELDS.map((f, i) => `${f.label}:\n${(parts[i] ?? "").trim()}`).join("\n\n");
export const prdReady = (parts: string[]) => PRD_FIELDS.every((_, i) => (parts[i] ?? "").trim().length >= MIN_PART);

const SCORED: Record<"strategy" | "prd" | "critique", string[]> = {
  strategy: ["A clear recommendation", "Assumptions you name", "What you would not do"],
  prd: ["Problem before solution", "Non-goals", "A success measure"],
  critique: ["The real flaws found", "Why each one matters", "A fix for each"],
};
export const LABELS: Record<Kind, [string, string, string]> = {
  prioritization: ["Read", "Answer", "Feedback"],
  interview: ["Read", "Ask", "Feedback"],
  strategy: ["Read", "Write", "Feedback"],
  prd: ["Read", "Draft", "Feedback"],
  critique: ["Read", "Review", "Feedback"],
};
export const KIND_NAME: Record<Kind, string> = {
  prioritization: "Prioritization", interview: "Customer interview", strategy: "Strategy", prd: "Write a PRD", critique: "Spot the flaw",
};

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

type Props = {
  kind: "strategy" | "prd" | "critique"; c: Case; text: string; parts: string[];
  setText: (t: string) => void; setPart: (i: number, t: string) => void;
  busy: boolean; err: string; submit: () => void;
};

/** Strategy, PRD and spot-the-flaw: a brief on the left, the learner's written answer on the right. */
export default function Written({ kind, c, text, parts, setText, setPart, busy, err, submit }: Props) {
  const pub = c.public;
  const ready = kind === "prd" ? prdReady(parts) : text.trim().length >= 40;
  const total = kind === "prd" ? parts.join(" ") : text;
  const filled = PRD_FIELDS.filter((_, i) => (parts[i] ?? "").trim().length >= MIN_PART).length;
  const brief: ReactNode = kind === "strategy" ? <>
    <p className="lead">{pub.context}</p>
    <TaskCard>{pub.question}</TaskCard></>
    : kind === "prd" ? <>
      <p className="lead">A message from a colleague: <i>&ldquo;{pub.request}&rdquo;</i></p>
      <p className="aside" style={{ margin: 0 }}>{pub.context}</p>
      <TaskCard>Write a one-page PRD for this request.</TaskCard></>
      : <>
        <p className="lead">{pub.intro}</p>
        <div className="sticker material" style={{ borderRadius: 8 }}><Label>The material</Label><p style={{ margin: "6px 0 0", fontSize: 16, whiteSpace: "pre-wrap" }}>{pub.artifact}</p></div>
        <TaskCard>Find what is wrong, say why it matters, and what you would change.</TaskCard></>;
  return <div className="split">
    <section className="sheet main stack" aria-labelledby="case-title">
      <h1 id="case-title">{pub.title}</h1>
      {brief}
      <p className="scoredline"><b>Scored on</b> &middot; {SCORED[kind].map((s) => s.toLowerCase()).join(" \u00b7 ")}</p>
    </section>
    <div className="side">
      <section className="sheet stack" aria-labelledby="ans-h">
        <h2 id="ans-h" className="asklabel" style={{ fontSize: 26 }}>{kind === "strategy" ? "Your recommendation" : kind === "prd" ? "Your one-pager" : "What is wrong, and what would you do?"}</h2>
        {kind === "prd"
          ? PRD_FIELDS.map((f, i) => <div key={f.key} className="stack" style={{ gap: 6 }}>
              <label className="label" htmlFor={`prd-${f.key}`}>{f.label}</label>
              <textarea id={`prd-${f.key}`} rows={f.rows} maxLength={MAX_PART} value={parts[i] ?? ""} onChange={(e) => setPart(i, e.target.value)} placeholder={f.hint} />
            </div>)
          : <textarea aria-labelledby="ans-h" rows={kind === "critique" ? 8 : 7} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={kind === "strategy" ? "Start with your answer in one sentence. Then name the assumptions and what you would leave out." : "List the problems, say why each one matters, and what you would change."} />}
        <div className="submitbar">
          <p className="aside" style={{ margin: 0, fontSize: 14 }}>{kind === "prd" && filled < 4 ? <><b className="gt">{filled} of 4 boxes filled</b> &middot; fill all four to submit</> : <>{words(total)} words &middot; draft saved on this device{ready ? "." : ". Write a few sentences to submit."}</>}</p>
          {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
          <div className="subrow">
            <button type="button" className="btn2 askcoach" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>
            <button className="btn" disabled={!ready || busy} onClick={submit}>{busy ? "Grading…" : "Submit answer"}</button>
          </div>
        </div>
      </section>
      <section className="sticker stack scoredbox" aria-label="What you are scored on"><Label>You are scored on</Label>
        <ol className="aside" style={{ margin: 0, paddingLeft: 20, fontSize: 15, fontStyle: "normal" }}>{SCORED[kind].map((s) => <li key={s}>{s}</li>)}</ol>
      </section>
    </div>
  </div>;
}
