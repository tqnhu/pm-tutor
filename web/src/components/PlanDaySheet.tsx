import { useState } from "react";
import { MOCK_KINDS, MockKind } from "../api";
import { fmtDate, PlanDay, shortSkill } from "../lib";
import { Label } from "./ui";

const triedText = (n: number) => (n === 0 ? "Not tried yet" : n === 1 ? "Tried once" : `Tried ${n} times`);

type Props = { day: PlanDay & { mock: MockKind }; mocks: Record<string, number>; onStart: (k: MockKind) => void; onClose: () => void };

/** The practice behind one day of the plan. Every kind of mock scores all the interview skills, so all are offered and the plan's is preselected. */
export default function PlanDaySheet({ day, mocks, onStart, onClose }: Props) {
  const [kind, setKind] = useState<MockKind>(day.mock);
  const label = (k: MockKind) => MOCK_KINDS.find((x) => x.id === k)!.label;
  const isMock = day.kind === "mock";
  return <div className="sheetwrap daywrap" onClick={onClose} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }}>
    <div className="leave daysheet" role="dialog" aria-modal="true" aria-labelledby="pd" onClick={(e) => e.stopPropagation()}>
      <div className="cardhead"><Label>{fmtDate(day.date)}{day.today ? " · today" : ""}</Label><button type="button" className="link" onClick={onClose}>Close</button></div>
      <h2 id="pd" style={{ fontSize: 26, margin: 0 }}>{isMock ? `${label(day.mock)} mock interview` : `Practise ${shortSkill(day.label)}`}</h2>
      <p className="aside" style={{ margin: 0 }}>{isMock ? "This is the mock in your plan. You can pick another kind." : "Every kind of mock scores this skill. Pick one."}</p>
      <div className="stack" style={{ gap: 8 }}>
        {MOCK_KINDS.map((k) => <button type="button" key={k.id} className="kindopt" aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>
          <span><b>{k.label} mock</b><span className="tried">{triedText(mocks[k.id] ?? 0)}</span></span>
          {k.id === day.mock && <span className="sugg">Suggested</span>}
        </button>)}
      </div>
      <button type="button" className="btn" autoFocus onClick={() => onStart(kind)}>Start {label(kind).toLowerCase()} mock</button>
      <p className="daynote">Five questions, scored on all four interview skills.</p>
    </div>
  </div>;
}
