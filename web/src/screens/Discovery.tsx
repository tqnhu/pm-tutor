import { useState } from "react";
import { askCustomer } from "../api";
import { Label } from "../components/ui";
import type { Saved } from "./Practice";

type Props = { state: Saved; update: (p: Partial<Saved>) => void; busy: boolean; err: string; setErr: (e: string) => void; send: (answer: string) => void };

export default function Discovery({ state, update, busy, err, setErr, send }: Props) {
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
    } catch (e) { setErr((e as Error).message); } finally { setAsking(false); }
  };
  const done = left <= 0;
  const canSummarise = chat.length > 0;
  return <div className="split">
    <section className="sheet main" aria-label="The interview">
      <div className="stack" style={{ gap: 10 }}>
        <h1>{pub.title}</h1>
        <p className="lead">{pub.situation}</p>
        <p className="aside" style={{ margin: 0 }}>{pub.persona_intro}</p>
      </div>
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
        {!done && <label className="field"><span className="label">Your question &middot; {left} left</span>
          <textarea rows={3} value={q} maxLength={500} onChange={(e) => setQ(e.target.value)} placeholder="One question at a time." />
        </label>}
        {err && <p className="err" role="alert">{err}</p>}
        {!done && <button className="btn" disabled={!q.trim() || asking} onClick={ask}>{asking ? "Customer is replying…" : "Ask"}</button>}
        <button className={done ? "btn" : "btn2"} disabled={!canSummarise} onClick={() => update({ summarising: true })}>{done ? "Out of questions: write your summary" : "I have heard enough"}</button>
      </section>}
      {summarising && <section className="sheet stack">
        <label className="field"><span className="label">The underlying problem, in two sentences</span>
          <textarea rows={4} value={why} maxLength={1000} onChange={(e) => update({ why: e.target.value })} placeholder="What is really going wrong for them, and what did they say that shows it?" />
        </label>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn" disabled={why.trim().length < 20 || busy} onClick={() => send(why.trim())}>{busy ? "Grading…" : "Submit summary"}</button>
        <button className="btn2" onClick={() => update({ summarising: false })}>Back to the interview</button>
      </section>}
    </div>
  </div>;
}
