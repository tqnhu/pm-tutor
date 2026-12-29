import { useState } from "react";
import { askCustomer } from "../api";
import { Label } from "../components/ui";
import CaseStrip, { Story, Who } from "../components/CaseStrip";
import { personName } from "../caseText";
import ReportLink from "../components/Report";
import type { Saved } from "./Practice";

type Props = { state: Saved; update: (p: Partial<Saved>) => void; busy: boolean; err: string; setErr: (e: string) => void; send: (answer: string) => void; refresh: () => Promise<void>; onAnother?: () => void };

export default function Discovery({ state, update, busy, err, setErr, send, refresh, onAnother }: Props) {
  const { chat, left, summarising, why } = state;
  const pub = state.case.public;
  const [q, setQ] = useState("");
  const [asking, setAsking] = useState(false);
  const ask = async () => {
    if (!q.trim() || asking) return;
    setAsking(true); setErr("");
    try {
      const r = await askCustomer(state.case.scenario_id, q.trim());
      update({ chat: [...chat, { q: q.trim(), a: r.answer }], left: r.questions_left });
      setQ("");
    } catch (e) {
      setErr((e as Error).message);
      await refresh(); // another device may have asked first
    } finally { setAsking(false); }
  };
  const done = left <= 0;
  const canSummarise = chat.length > 0;
  const name = personName(pub.persona_intro);
  return <div className="stack" style={{ gap: 24 }}>
    <CaseStrip title={<h1>{pub.title}</h1>} text={[pub.situation, pub.persona_intro]}
      context={<><Story text={pub.situation} /><Who name={name || "Customer"}><p>{pub.persona_intro}</p></Who></>}
      question={`Find out what is really going wrong. ${left > 0 ? `You have ${left} question${left === 1 ? "" : "s"} left.` : "You are out of questions."}`}
      steps={["Ask about what happened", "Sum up the underlying problem in two sentences"]} />
    <div className="split">
    <section className="sheet main" aria-label="The interview">
      <div className="rule"><Label>The conversation</Label></div>
      <div className="stack" aria-live="polite">
        {chat.length === 0 && <p className="aside" style={{ margin: 0 }}>Ask about what happened, not what they want. Try &ldquo;Tell me about the last time&hellip;&rdquo;</p>}
        {chat.map((m, i) => <div className="stack" key={i} style={{ gap: 8 }}>
          <div className="note"><Label>You</Label><br />{m.q}</div>
          <div className="reply"><Label>Customer</Label><br />{m.a}</div>
        </div>)}
      </div>
    </section>
    <div className="side">
      {!summarising && <section className="sheet stack">
        <div className="submitbar stack" style={{ gap: 10 }}>
          {!done && <label className="field"><span className="label">Your question &middot; {left} left</span>
            <textarea rows={2} value={q} maxLength={500} onChange={(e) => setQ(e.target.value)} placeholder="One question at a time." />
          </label>}
          {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
          <div className="subrow">
            <button className={done ? "btn" : "btn2"} disabled={!canSummarise} onClick={() => update({ summarising: true })}>{done ? "Write your summary" : "I have heard enough"}</button>
            {!done && <button className="btn" disabled={!q.trim() || asking} onClick={ask}>{asking ? "Replying…" : "Ask"}</button>}
          </div>
        </div>
      </section>}
      {summarising && <section className="sheet stack">
        <h2 className="sumhead">What is really going wrong?</h2>
        <p className="aside sumhint" style={{ margin: 0 }}>Two sentences. Say what the problem is and what the customer said that shows it.</p>
        <label className="field"><span className="label">The underlying problem, in two sentences</span>
          <textarea rows={5} value={why} maxLength={1000} onChange={(e) => update({ why: e.target.value })} placeholder="What is really going wrong for them, and what did they say that shows it?" />
        </label>
        {why.trim().length < 20 && <p className="aside" style={{ margin: 0, fontSize: 14 }}>At least 20 characters.</p>}
        <div className="submitbar stack" style={{ gap: 10 }}>
          {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
          <div className="subrow">
            <button className="btn2" onClick={() => update({ summarising: false })}>Back</button>
            <button className="btn" disabled={why.trim().length < 20 || busy} onClick={() => send(why.trim())}>{busy ? "Grading…" : "Submit summary"}</button>
          </div>
        </div>
      </section>}
      <ReportLink at={{ scenario_id: state.case.scenario_id }} targets={["case"]} label="Report this case" forJob={pub.for_job} onAnother={onAnother} />
    </div>
    </div>
  </div>;
}
