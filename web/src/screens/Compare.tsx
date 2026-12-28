import { ReactNode, useEffect, useState } from "react";
import { Comparison, modelAnswer } from "../api";
import { Label, Num } from "../components/ui";
import ReportLink from "../components/Report";
import useIsDesktop from "../layout/useIsDesktop";
import { Marked } from "./Mock";

/** Case types that are one written answer to a brief. Conversations (interviews, mocks, pushback) have no model answer. */
export const COMPARABLE: string[] = ["prioritization", "strategy", "prd", "critique", "metrics", "experiment"];

// A request in flight is shared, so leaving and coming back while it is being written does not ask the model twice.
const pending = new Map<string, Promise<Comparison>>();
function load(gradeId: string) {
  let p = pending.get(gradeId);
  if (!p) {
    p = modelAnswer(gradeId).finally(() => pending.delete(gradeId));
    pending.set(gradeId, p);
  }
  return p;
}

export function CompareEntry({ onOpen }: { onOpen: () => void }) {
  return <section className="sheet stack compareentry" aria-label="Compare" style={{ gap: 10 }}>
    <Label>Compare</Label>
    <div className="serif" style={{ fontSize: 20 }}>See how a strong answer handles this case.</div>
    <button type="button" className="btn2" onClick={onOpen}>Compare with a model answer</button>
  </section>;
}

export default function Compare({ gradeId, backLabel, onBack, actions }: { gradeId: string; backLabel: string; onBack: () => void; actions?: ReactNode }) {
  const desktop = useIsDesktop();
  const [data, setData] = useState<Comparison | null>(null);
  const [err, setErr] = useState<{ msg: string; limited: boolean } | null>(null);
  const [tries, setTries] = useState(0);
  const [tab, setTab] = useState<"model" | "yours">("model");
  useEffect(() => {
    let live = true;
    setErr(null);
    load(gradeId).then((d) => { if (live) setData(d); },
      (e) => { if (live) setErr({ msg: (e as Error).message, limited: (e as { status?: number }).status === 429 }); });
    return () => { live = false; };
  }, [gradeId, tries]);

  const top = <div className="fbtop mockfbtop pushfbtop"><button type="button" className="link backlink" onClick={onBack}>&larr; {backLabel}</button></div>;
  if (err) return <>{top}<section className="sheet stack" style={{ gap: 10 }}>
    <p className="err" role="alert" style={{ margin: 0 }}>{err.msg}</p>
    {!err.limited && <button type="button" className="btn2" onClick={() => setTries((n) => n + 1)}>Try again</button>}
  </section></>;
  if (!data) return <>{top}<section className="sheet stack" role="status" style={{ gap: 8 }}>
    <div className="serif" style={{ fontSize: 20 }}>Writing a model answer…</div>
    <p className="aside" style={{ margin: 0, fontSize: 15 }}>You can leave this screen. It will be in History once it is ready.</p>
  </section></>;

  const yours = data.your_answer;
  const model = <section className="sheet stack" aria-label="Model answer" style={{ gap: 10 }}>
    {desktop && <Label>Model answer</Label>}<Marked text={data.model_answer} quotes={data.differences.map((d) => d.quote)} /></section>;
  const mine = <section className="sheet stack" aria-label="Your answer" style={{ gap: 10 }}>
    {desktop && <Label>Your answer</Label>}<p style={{ margin: 0, whiteSpace: "pre-wrap", lineHeight: 1.7 }}>{yours}</p></section>;
  return <>
    {top}
    <h1>{data.title || "Model answer"}</h1>
    <p className="aside" style={{ margin: 0, fontSize: 14 }}>One strong answer, not the only one. Reading it does not change your score or mastery.</p>
    {!yours && <p className="note3" role="note">Your text was not kept, so there is only the model answer.</p>}
    {!yours ? model : desktop ? <div className="cmpcols">{mine}{model}</div> : <>
      <div className="anstabs" role="group" aria-label="Which answer">
        <button type="button" aria-pressed={tab === "model"} onClick={() => setTab("model")}>Model answer</button>
        <button type="button" aria-pressed={tab === "yours"} onClick={() => setTab("yours")}>Yours</button>
      </div>
      {tab === "model" ? model : mine}
    </>}
    {data.differences.length > 0 && <>
      <Label>What it did that yours did not</Label>
      <div className="difflist">{data.differences.map((d, i) => <section className="plate stack" key={d.quote} aria-label={d.name} style={{ gap: 8, padding: "16px 18px" }}>
        <div className="serif" style={{ fontSize: 17 }}><Num n={i + 1} /> {d.name}</div>
        <p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{d.point}</p>
      </section>)}</div>
    </>}
    <ReportLink at={{ grade_id: gradeId }} targets={["model_answer"]} label="Report this model answer" />
    {actions && <section className="submitbar stack nextbar" aria-label="Actions"><div className="actions subrow">{actions}</div></section>}
    {actions && !desktop && <div className="cmpspace" />}
  </>;
}
