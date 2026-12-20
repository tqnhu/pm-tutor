import { Item, Result } from "../api";
import { Bar, Label, Steps } from "../components/ui";

export default function Feedback({ result, items, onNext, onDone }: { result: Result; items: Item[]; onNext: () => void; onDone: () => void }) {
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const labels: [string, string, string] = result.type === "interview" ? ["Read the case", "Ask the customer", "Get feedback"] : ["Read the case", "Rank and explain", "Get feedback"];
  return <>
    <Steps at={3} labels={labels} />
    <div className="split">
      <div className="main">
        <section className="sticker hero stack" aria-labelledby="fb">
          <Label>Your feedback</Label>
          <h1 id="fb" style={{ fontSize: 26, lineHeight: 1.3 }}>Scored against a rubric, with your own words as evidence.</h1>
          <p className="lead" style={{ whiteSpace: "pre-wrap" }}>{result.feedback}</p>
        </section>
        <section className="sheet stack" aria-label="The answer key">
          <Label>The answer key</Label>
          {result.answer_key.top3
            ? <><div className="serif" style={{ fontSize: 20 }}>{result.answer_key.top3.map((id, i) => `${i + 1}. ${name(id)}`).join("  ·  ")}</div>
                <p style={{ margin: 0, fontSize: 15, color: "var(--color-secondary)" }}>{result.answer_key.rationale}</p></>
            : <><div className="serif" style={{ fontSize: 20 }}>{result.answer_key.underlying_problem}</div>
                <p style={{ margin: 0, fontSize: 15, color: "var(--color-secondary)" }}>They asked for: {result.answer_key.stated_request}</p></>}
        </section>
      </div>
      <div className="side" style={{ gap: 18 }}>
        {result.scores.map((s, i) => <section className="plate score" key={s.skill} aria-label={s.name}>
          <div className="head"><h3><span style={{ color: "var(--color-green)" }}>{i + 1}</span>&nbsp; {s.name}</h3>
            <span className="big" aria-label={`Score ${s.score} out of 5`}>{s.score}<small> of 5</small></span></div>
          <p style={{ margin: 0, fontSize: 15, color: "var(--color-warm-ink)" }}>{s.reason}</p>
          <q>{s.quote}</q>
          <Bar pct={s.after} />
          <div className="mastery"><span>Mastery {s.before}%</span><span aria-hidden="true">&rarr;</span><b>{s.after}%</b><span style={{ flex: 1 }} /><span className="aside" style={{ margin: 0, fontSize: 14 }}>Next review in {s.next_review_in_days} day{s.next_review_in_days === 1 ? "" : "s"}</span></div>
        </section>)}
        <div className="actions"><button className="btn inline" onClick={onNext}>Another case</button><button className="btn2" onClick={onDone}>Done for today</button></div>
      </div>
    </div>
  </>;
}
