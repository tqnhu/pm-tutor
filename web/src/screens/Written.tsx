import { Case, Kind } from "../api";
import { DecisionPicker, decisionLabel, ExperimentData } from "../components/Experiment";
import { Label, Tips } from "../components/ui";
import ReportLink from "../components/Report";
import CaseSheet, { Bars } from "../components/CaseSheet";
import { lines } from "../caseText";
import useIsDesktop from "../layout/useIsDesktop";

export const PRD_FIELDS = [
  { key: "problem", label: "Problem", rows: 3, hint: "Who has it, what happens today, how you know." },
  { key: "goal", label: "Goal and success measure", rows: 2, hint: "What should change, by how much, by when." },
  { key: "nongoals", label: "Non-goals", rows: 2, hint: "What this version will not do, and why." },
  { key: "solution", label: "Proposed solution", rows: 3, hint: "What you would build first." },
] as const;
export const METRIC_FIELDS = [
  { key: "primary", label: "Primary metric", rows: 3, hint: "The one number that should move: what you count, for whom, over how long." },
  { key: "guardrail", label: "Guardrail", rows: 2, hint: "What must not get worse, and the level where you would act." },
  { key: "wrong", label: "What would prove you wrong", rows: 3, hint: "The result, and the date, that would make you call it a failure." },
] as const;
export const EXPERIMENT_FIELDS = [
  { key: "why", label: "Why", rows: 5, hint: "Which numbers decided it, how sure they are, and anything that points the other way." },
  { key: "next", label: "What you would do next", rows: 3, hint: "The next step, and what you would tell the team." },
] as const;
type Field = { key: string; label: string; rows: number; hint: string };
/** The case types answered in separate boxes. */
export const BOXES: Partial<Record<Kind, readonly Field[]>> = { prd: PRD_FIELDS, metrics: METRIC_FIELDS, experiment: EXPERIMENT_FIELDS };
const MAX_PART = 900;
export const MIN_PART = 10;

/** The boxes joined into the single answer the grader reads. */
export const boxedAnswer = (fields: readonly Field[], parts: string[]) =>
  fields.map((f, i) => `${f.label}:\n${(parts[i] ?? "").trim()}`).join("\n\n");
/** An experiment answer starts with the decision, which the server reads from that first line. */
export const experimentAnswer = (pick: string | undefined, parts: string[]) => `Decision: ${decisionLabel(pick)}\n\n${boxedAnswer(EXPERIMENT_FIELDS, parts)}`;
export const boxesReady = (fields: readonly Field[], parts: string[]) => fields.every((_, i) => (parts[i] ?? "").trim().length >= MIN_PART);

export type WrittenKind = "strategy" | "prd" | "critique" | "metrics" | "experiment";
const SCORED: Record<WrittenKind, string[]> = {
  strategy: ["A clear recommendation", "Assumptions you name", "What you would not do"],
  prd: ["Problem before solution", "Non-goals", "A success measure"],
  critique: ["The real flaws found", "Why each one matters", "A fix for each"],
  metrics: ["The metric that matters", "A guardrail", "What would prove you wrong"],
  experiment: ["A decision that fits the data", "Size and certainty", "Looking past the headline"],
};
export const KIND_NAME: Record<Kind, string> = {
  prioritization: "Prioritization", interview: "Customer interview", strategy: "Strategy", prd: "Write a PRD", critique: "Spot the flaw", metrics: "Metrics and success",
  experiment: "Read an experiment",
};

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

type Props = {
  kind: WrittenKind; c: Case; pick?: string; setPick?: (id: string) => void; text: string; parts: string[];
  setText: (t: string) => void; setPart: (i: number, t: string) => void;
  busy: boolean; err: string; submit: () => void;
  onAnother?: () => void;
};

/** Strategy, PRD, spot-the-flaw, metrics and experiments: a brief on the left, the learner's written answer on the right. */
export default function Written({ kind, c, pick, setPick, text, parts, setText, setPart, busy, err, submit, onAnother }: Props) {
  const pub = c.public;
  const desktop = useIsDesktop();
  const fields = BOXES[kind];
  const revision = c.revision;
  const undecided = kind === "experiment" && !pick;
  const ready = fields ? boxesReady(fields, parts) && !undecided : text.trim().length >= 40;
  const total = fields ? parts.join(" ") : text;
  const filled = fields?.filter((_, i) => (parts[i] ?? "").trim().length >= MIN_PART).length ?? 0;
  const count = ["", "one", "both", "three", "four"][fields?.length ?? 0];
  // The case in its own words. A sentence gets a person only when it names who is speaking or acting.
  const view = kind === "strategy" ? { text: lines(pub.context), question: pub.question, steps: ["Say what you would do", "Name your assumptions", "Say what you would not do"] }
    : kind === "prd" ? { text: [{ who: "A colleague", text: `A message from a colleague: \u201C${pub.request}\u201D` }, ...lines(pub.context)],
      question: "Write a one-page PRD for this request.", steps: PRD_FIELDS.map((f) => f.label) }
    : kind === "metrics" ? { text: [...lines(pub.context), ...lines(pub.change)],
      question: "Say how you would know it worked, and how you would know it did not.", steps: METRIC_FIELDS.map((f) => f.label) }
    : kind === "experiment" ? { text: lines(pub.context),
      question: "Ship it, stop it, or say the test cannot tell you yet.", steps: ["Decide", ...EXPERIMENT_FIELDS.map((f) => f.label)] }
    : { text: [...lines(pub.intro), ...lines(pub.artifact)],
      question: "Find what is wrong, say why it matters, and what you would change.", steps: ["Find what is wrong", "Say why it matters", "Say what you would change"] };
  const results = (drawn: boolean) => <>
    {drawn && pub.metrics?.map((m) => <Bars key={m.name} title={m.name} max={Math.max(...pub.metrics!.flatMap((x) => [x.old, x.new])) * 1.15 || 1}
      rows={[{ label: "Old", value: m.old, shown: `${m.old.toFixed(1)}%` }, { label: "New", value: m.new, shown: `${m.new.toFixed(1)}%` }]} />)}
    <ExperimentData pub={pub} />
  </>;
  return <div className="split">
    <section className="main stack" aria-labelledby="case-title">
      <CaseSheet title={<h1 id="case-title">{pub.title}</h1>} {...view}>{kind === "experiment" ? results : undefined}</CaseSheet>
      {revision ? <Tips tips={revision.tips} /> : <p className="scoredline"><b>Scored on</b> &middot; {SCORED[kind].map((s) => s.toLowerCase()).join(" \u00b7 ")}</p>}
    </section>
    <div className="side">
      <section className="sheet stack" aria-labelledby="ans-h">
        <h2 id="ans-h" className="asklabel" style={{ fontSize: 26 }}>{revision ? "Revise your answer" : kind === "strategy" ? "Your recommendation" : kind === "prd" ? "Your one-pager" : kind === "metrics" ? "Your success case" : kind === "experiment" ? "Your decision" : "What is wrong, and what would you do?"}</h2>
        {kind === "experiment" && <DecisionPicker value={pick} onPick={(id) => setPick?.(id)} />}
        {fields
          ? fields.map((f, i) => <div key={f.key} className="stack" style={{ gap: 6 }}>
              <label className="label" htmlFor={`box-${f.key}`}>{f.label}</label>
              <textarea id={`box-${f.key}`} rows={f.rows} maxLength={MAX_PART} value={parts[i] ?? ""} onChange={(e) => setPart(i, e.target.value)} placeholder={f.hint} />
            </div>)
          : <textarea aria-labelledby="ans-h" rows={kind === "critique" ? 8 : 7} maxLength={3000} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={kind === "strategy" ? "Start with your answer in one sentence. Then name the assumptions and what you would leave out." : "List the problems, say why each one matters, and what you would change."} />}
        <div className="submitbar">
          <p className="aside" style={{ margin: 0, fontSize: 14 }}>{fields && filled < fields.length ? <><b className="gt">{filled} of {fields.length} boxes filled</b> &middot; {undecided ? "pick a decision and " : ""}fill {count === "both" ? "both" : `all ${count}`} to submit</> : undecided ? <><b className="gt">No decision yet</b> &middot; pick one to submit</> : revision ? <>Starts from your last answer</> : <>{words(total)} words &middot; draft saved{ready ? "." : ". Write a few sentences to submit."}</>}</p>
          {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
          <div className="subrow">
            {!desktop && <button type="button" className="btn2 askcoach" onClick={() => window.dispatchEvent(new Event("coach:open"))}>Ask the coach</button>}
            <button className="btn" disabled={!ready || busy} onClick={submit}>{busy ? "Grading…" : revision ? "Submit revision" : "Submit answer"}</button>
          </div>
        </div>
        <ReportLink at={{ scenario_id: c.scenario_id }} targets={["case"]} label="Report this case" forJob={pub.for_job} onAnother={onAnother} />
      </section>
      {!revision && <section className="sticker stack scoredbox" aria-label="What you are scored on"><Label>You are scored on</Label>
        <ol className="aside" style={{ margin: 0, paddingLeft: 20, fontSize: 15, fontStyle: "normal" }}>{SCORED[kind].map((s) => <li key={s}>{s}</li>)}</ol>
      </section>}
    </div>
  </div>;
}
