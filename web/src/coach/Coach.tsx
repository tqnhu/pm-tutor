import { createContext, ReactNode, useContext, useEffect, useRef, useState } from "react";
import { askCoach, CoachMsg, CoachPhase, CoachThread, getCoach } from "../api";

/** What the screen in front of the learner tells the coach. The server builds the real context itself,
 * so the answer key can never be sent from here. */
export type CoachCtx = { sid?: string; phase: CoachPhase; label: string; draft?: string; plan?: string; locked?: string | null };
type Shared = { ref: { current: CoachCtx | null }; key: string; setKey: (k: string) => void };
const Ctx = createContext<Shared>({ ref: { current: null }, key: "", setKey: () => {} });

export function CoachProvider({ children }: { children: ReactNode }) {
  const ref = useRef<CoachCtx | null>(null);
  const [key, setKey] = useState("");
  return <Ctx.Provider value={{ ref, key, setKey }}>{children}<CoachDock /></Ctx.Provider>;
}

/** A screen calls this with its context, or null when the coach does not apply. */
export function useCoach(ctx: CoachCtx | null) {
  const { ref, setKey } = useContext(Ctx);
  const key = ctx ? `${ctx.sid ?? "plan"}|${ctx.phase}|${ctx.locked ?? ""}|${ctx.label}` : "";
  useEffect(() => { ref.current = ctx; });
  useEffect(() => { setKey(key); return () => { ref.current = null; setKey(""); }; }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
}

const STARTERS: Record<CoachPhase, string[]> = {
  case: ["Where do I start?", "What should I look for in the evidence?"],
  feedback: ["Why not higher?", "What would a stronger answer say?", "What should I practise next?"],
  plan: ["Why is today's task first?", "I only have 15 minutes today", "Can I skip a mock?"],
};

function CoachDock() {
  const { ref, key } = useContext(Ctx);
  const [open, setOpen] = useState(false);
  const [thread, setThread] = useState<CoachThread | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const ctx = ref.current;
  useEffect(() => { const on = () => setOpen(true); window.addEventListener("coach:open", on); return () => window.removeEventListener("coach:open", on); }, []);

  useEffect(() => { document.body.classList.toggle("coach-open", open && key !== ""); return () => document.body.classList.remove("coach-open"); }, [open, key]);
  useEffect(() => {
    setThread(null); setErr(""); setText("");
    if (!key || !open) return;
    let live = true;
    getCoach(ref.current?.sid).then((t) => { if (live) setThread(t); }).catch(() => { if (live) setErr("The coach could not load just now."); });
    return () => { live = false; };
  }, [key, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) input.current?.focus(); }, [open, thread]);
  useEffect(() => { log.current?.scrollTo?.({ top: log.current.scrollHeight }); }, [thread, busy]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  if (!key || !ctx) return null;
  const asks = thread?.asks ?? 0;
  const locked = ctx.locked ?? thread?.locked ?? null;
  const left = thread?.left_today;

  const send = async (q: string) => {
    q = q.trim();
    if (!q || busy || !thread) return;
    const c = ref.current;
    setBusy(true); setErr(""); setText("");
    const mine: CoachMsg = { role: "user", content: q };
    setThread({ ...thread, messages: [...thread.messages, mine] });
    try {
      const a = await askCoach({ text: q, sid: c?.sid, draft: c?.draft, plan: c?.plan });
      setThread((t) => t && { ...t, phase: a.phase, asks: a.asks, left_today: a.left_today, messages: [...t.messages, { role: "assistant", content: a.reply }] });
    } catch (e) {
      setErr((e as Error).message);
      setThread((t) => t && { ...t, messages: t.messages.slice(0, -1) });
      setText(q);
    } finally { setBusy(false); }
  };

  if (!open && locked) return null; // no help while the exercise is being scored fairly
  if (!open) return <button className="coach-fab" aria-expanded="false" onClick={() => setOpen(true)}>Coach{asks > 0 && <span className="n" aria-label={`${asks} asked`}>{asks}</span>}</button>;

  // Hints only apply while the learner is still working; the Nth coach reply in a case is hint N, capped at 2.
  const label = (i: number) => (thread?.phase === "case" ? `Hint ${Math.min(thread.messages.slice(0, i + 1).filter((m) => m.role === "assistant").length, 2)} of 2` : "");
  return <>
    <div className="coach-scrim" onClick={() => setOpen(false)} aria-hidden="true" />
    <aside className="coach" role="complementary" aria-label="Coach">
      <div className="grab" aria-hidden="true" />
      <div className="coach-head"><b>Coach</b><button className="x" aria-label="Collapse the coach" onClick={() => setOpen(false)}>×</button></div>
      <div className="coach-ctx">{locked ? "Not available right now" : ctx.phase === "case" ? `Looking at: ${ctx.label} · your draft · answer key hidden until you submit` : ctx.phase === "feedback" ? `Looking at: ${ctx.label} · your answer, the score and the key` : `Looking at: ${ctx.label}`}</div>
      <div className="coach-body" ref={log} aria-live="polite">
        {!thread && !err && <p className="aside" style={{ margin: 0 }}>Loading…</p>}
        {locked && <p className="coach-lock">{locked}</p>}
        {thread && !locked && thread.messages.length === 0 && <>
          <p className="aside" style={{ margin: 0, fontSize: 15 }}>Ask about this {ctx.phase === "plan" ? "plan" : ctx.phase === "feedback" ? "feedback" : "exercise"}. {ctx.phase === "case" ? "You get a nudge first, then a fuller explanation. The coach never writes your answer." : ""}</p>
          <div className="chips">{STARTERS[ctx.phase].map((s) => <button key={s} className="btn2" onClick={() => void send(s)} disabled={busy}>{s}</button>)}</div></>}
        {thread?.messages.map((m, i) => m.role === "user"
          ? <div key={i} className="dm me">{m.content}</div>
          : <div key={i} className="dm c">{label(i) && <div className="hl">{label(i)}</div>}{m.content}</div>)}
        {busy && <p className="aside" style={{ margin: 0, fontSize: 14 }} aria-busy="true">The coach is thinking…</p>}
        {err && <p className="err" role="alert" style={{ margin: 0 }}>{err}</p>}
      </div>
      {!locked && <form className="coach-foot" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <div className="coach-row">
          <input ref={input} aria-label="Ask the coach" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Ask the coach…" disabled={!thread || busy || left === 0} />
          <button className="btn2" type="submit" disabled={!thread || busy || !text.trim() || left === 0}>Ask</button>
        </div>
        <div className="coach-meta">{asks > 0 ? `Asked ${asks} time${asks === 1 ? "" : "s"} · saved with this ${ctx.phase === "plan" ? "plan" : "answer"} · ` : ""}{left === undefined ? "" : left === 0 ? "No messages left today" : `${left} left today`}</div>
      </form>}
    </aside>
  </>;
}
