import { Item, Result } from "../api";
import { Bar, Title } from "../components/ui";

export default function Feedback({ result, items, onNext, onDone }: { result: Result; items: Item[]; onNext: () => void; onDone: () => void }) {
  const name = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  return <>
    <Title title="Your feedback" sub="Scored against a rubric, with your own words as evidence." />
    <div className="sheet"><p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{result.feedback}</p></div>
    <div className="sheet">
      {result.scores.map((s) => <div className="row" key={s.skill}>
        <div><span>{s.name}</span><b className="serif" aria-label={`Score ${s.score} out of 5`}>{s.score}/5</b></div>
        <p className="aside" style={{ margin: 0, fontSize: 15 }}>&ldquo;{s.quote}&rdquo;</p>
        <span style={{ fontSize: 14 }}>{s.reason}</span>
        <Bar pct={s.after} />
        <span className="label">Mastery {s.before}% &rarr; {s.after}% &middot; review in {s.next_review_in_days} day{s.next_review_in_days === 1 ? "" : "s"}</span>
      </div>)}
    </div>
    <div className="sticker stack">
      <div className="label">The answer key</div>
      {result.answer_key.top3
        ? <><div className="serif" style={{ fontSize: 18 }}>{result.answer_key.top3.map((id, i) => `${i + 1}. ${name(id)}`).join("  ·  ")}</div>
            <p style={{ margin: 0, fontSize: 15 }}>{result.answer_key.rationale}</p></>
        : <><div className="serif" style={{ fontSize: 18 }}>{result.answer_key.underlying_problem}</div>
            <p style={{ margin: 0, fontSize: 15 }}>They asked for: {result.answer_key.stated_request}</p></>}
    </div>
    <button className="btn" onClick={onNext}>Another case</button>
    <button className="link" onClick={onDone}>Done for today</button>
  </>;
}
