import { useCallback, useEffect, useRef, useState } from "react";

/** The case clock. It runs for at most 30 minutes, pauses itself when the learner goes away, and can be turned off. */
export const MAX_SECONDS = 30 * 60;
export const IDLE_SECONDS = 120;
/** Suggested minutes per case type: the bar fills to this, then the pill turns red. */
export const SUGGESTED_MIN: Record<string, number> = { prioritization: 15, interview: 20, strategy: 20, prd: 25, critique: 15, metrics: 15, experiment: 15 };
export const suggestedFor = (type: string) => SUGGESTED_MIN[type] ?? 20;

/** startedAt is when the clock last started; elapsed holds the seconds before a pause. */
export type Clock = { startedAt: number; elapsed?: number; paused?: boolean; auto?: boolean };

export const elapsedAt = (c: Clock, now: number) =>
  Math.min(MAX_SECONDS, (c.elapsed ?? 0) + (c.paused ? 0 : Math.max(0, Math.floor((now - c.startedAt) / 1000))));
export const pauseAt = (c: Clock, ts: number, auto: boolean): Clock => ({ ...c, elapsed: elapsedAt(c, ts), paused: true, auto });
export const resumeAt = (c: Clock, now: number): Clock => ({ ...c, paused: false, auto: false, startedAt: now });
export const restartAt = (now: number): Clock => ({ startedAt: now, elapsed: 0, paused: false, auto: false });
export const isStopped = (c: Clock | null) => !!c && !!c.paused && (c.elapsed ?? 0) >= MAX_SECONDS;
export const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const offKey = (lid: string) => `pm-tutor.notimer.${lid}`;
const readOff = (lid: string) => { try { return localStorage.getItem(offKey(lid)) === "1"; } catch { return false; } };
const writeOff = (lid: string, v: boolean) => { try { v ? localStorage.setItem(offKey(lid), "1") : localStorage.removeItem(offKey(lid)); } catch { /* storage unavailable */ } };
const readSeen = (key: string) => { try { return Number(localStorage.getItem(key)) || 0; } catch { return 0; } };
const writeSeen = (key: string, t: number) => { try { localStorage.setItem(key, String(t)); } catch { /* storage unavailable */ } };

/** Drives a Clock held in the caller's state. `apply` receives each new clock to store. */
export function useClock(clock: Clock | null, apply: (c: Clock) => void, live: boolean, lid: string, seenKey: string) {
  const [off, setOffState] = useState(() => readOff(lid));
  const [secs, setSecs] = useState(() => (clock ? elapsedAt(clock, Date.now()) : 0));
  const ref = useRef(clock);
  ref.current = clock;
  const last = useRef(Date.now()); // the last time the learner typed, clicked or scrolled
  const running = live && !off && !!clock && !clock.paused;

  useEffect(() => { // a clock left running across a reload: pause it where the learner was last seen
    const c = ref.current;
    if (!c || !live || off || c.paused) return;
    const seen = readSeen(seenKey), now = Date.now();
    if (seen && now - seen > IDLE_SECONDS * 1000) apply(pauseAt(c, seen, true));
    else if (elapsedAt(c, now) >= MAX_SECONDS) apply(pauseAt(c, now, false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!running) return;
    const mark = () => { last.current = Date.now(); };
    const events = ["keydown", "pointerdown", "pointermove", "wheel", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    const hidden = () => { const c = ref.current; if (document.hidden && c && !c.paused) apply(pauseAt(c, Date.now(), true)); };
    document.addEventListener("visibilitychange", hidden);
    last.current = Date.now();
    return () => { events.forEach((e) => window.removeEventListener(e, mark, { capture: true })); document.removeEventListener("visibilitychange", hidden); };
  }, [running]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    setSecs(elapsedAt(c, Date.now()));
    if (!running) return;
    const t = setInterval(() => {
      const cur = ref.current;
      if (!cur || cur.paused) return;
      const now = Date.now();
      writeSeen(seenKey, now);
      if (elapsedAt(cur, now) >= MAX_SECONDS) apply(pauseAt(cur, now, false));
      else if (now - last.current > IDLE_SECONDS * 1000) apply(pauseAt(cur, last.current, true));
      else setSecs(elapsedAt(cur, now));
    }, 1000);
    return () => clearInterval(t);
  }, [clock?.startedAt, clock?.elapsed, clock?.paused, running]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = useCallback(() => { // pause, resume, or (after the 30-minute stop) start a fresh run
    const c = ref.current;
    if (!c) return;
    const now = Date.now();
    last.current = now;
    if (!c.paused) apply(pauseAt(c, now, false));
    else if (isStopped(c)) apply(restartAt(now));
    else apply(resumeAt(c, now));
  }, [apply]);

  const setOff = useCallback((v: boolean) => {
    writeOff(lid, v);
    setOffState(v);
    if (!v) apply(restartAt(Date.now())); // turning the timer back on starts from 0:00
  }, [apply, lid]);

  return { secs, off, paused: !!clock?.paused, auto: !!clock?.auto, stopped: isStopped(clock), toggle, setOff };
}
