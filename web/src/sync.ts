/** Keeps unfinished cases and drafts the same on every device a learner uses.
 *
 * localStorage is what the screens read and write, so typing works offline. A record that has changed
 * is marked `dirty` and sent to the server with `rev`, the server version it was made on top of. The
 * server refuses a save made on an old version, and the device then takes the newer copy. The case and
 * the conversation always come from the server. If the newer copy changed only the clock, this device
 * keeps its own text and saves it on top; if both changed the text, the server's wins. */
import { useCallback, useEffect, useRef } from "react";
import { deleteWork, getWork, LEARNER, saveWork, type Work } from "./api";
import type { Mode, SavedMock } from "./screens/Mock";
import type { Saved } from "./screens/Practice";
import { elapsedAt } from "./timer";

export type Synced = { rev?: number; dirty?: boolean; graded?: boolean; base?: string };
/** "" nothing to say; "updated" another device changed this; "gone" another device finished or discarded it. */
export type Note = "" | "updated" | "gone";
type Codec<S> = {
  key: string;
  sid: (s: S) => string;
  /** The stored fields that are synced, to tell whether they changed while a save was on its way. */
  stamp: (s: S) => string;
  /** What the learner wrote or chose, without the clock. `base` holds it as of the last sync. */
  text: (s: S) => string;
  draft: (s: S) => Record<string, unknown>;
  meta: (s: S) => Record<string, unknown> | undefined;
  fromServer: (w: Work) => S;
  /** Take over conversation turns the server has and this device does not. */
  catchUp: (s: S, w: Work) => S;
};

const practice = (slot: string): Codec<Saved & Synced> => ({
  key: `pm-tutor.practice.${LEARNER}${slot === "prioritization" ? "" : `.${slot}`}`,
  sid: (s) => s.case.scenario_id,
  stamp: (s) => JSON.stringify([s.picks, s.why, s.parts, s.summarising, s.startedAt, s.elapsed, s.paused, s.auto]),
  text: (s) => JSON.stringify([s.picks, s.why, s.parts ?? [], !!s.summarising]),
  draft: (s) => ({ picks: s.picks, why: s.why, parts: s.parts ?? [], summarising: s.summarising, elapsed: elapsedAt(s, Date.now()), paused: !!s.paused, auto: !!s.auto }),
  meta: (s) => ({ difficulty: s.case.difficulty, focus_skill: s.case.focus_skill, retake: s.case.retake, revision: s.case.revision }),
  fromServer: (w) => ({
    case: { scenario_id: w.sid, type: w.type as Saved["case"]["type"], focus_skill: w.focus_skill ?? "", difficulty: w.difficulty ?? "", public: w.public as Saved["case"]["public"], retake: w.retake, revision: w.revision },
    picks: w.draft.picks ?? [], why: w.draft.why ?? "", parts: w.draft.parts, summarising: !!w.draft.summarising,
    // the clock carries on from the saved seconds, so time between devices is not counted
    startedAt: Date.now(), elapsed: w.draft.elapsed ?? 0, paused: !!w.draft.paused, auto: !!w.draft.auto,
    chat: w.turns, left: w.questions_left ?? 10, rev: w.version,
  }),
  catchUp: (s, w) => (w.turns.length > s.chat.length ? { ...s, chat: w.turns, left: w.questions_left ?? s.left } : s),
});

const chat = (slot: "mock" | "pushback"): Codec<SavedMock & Synced> => ({
  key: `pm-tutor.${slot}.${LEARNER}`,
  sid: (s) => s.sid,
  stamp: (s) => JSON.stringify([s.reply ?? ""]),
  text: (s) => s.reply ?? "",
  draft: (s) => ({ reply: s.reply ?? "" }),
  meta: () => undefined,
  fromServer: (w) => {
    const p = w.public as Record<string, string>;
    return { sid: w.sid, kind: p.kind as Mode, role: p.role ?? p.stakeholder_role, setting: p.setting ?? p.situation, who: p.stakeholder_name, title: p.title, forJob: !!(w.public as { for_job?: boolean }).for_job,
      turns: w.turns, pending: w.pending ?? "", done: !!w.done, reply: w.draft.reply ?? "", rev: w.version };
  },
  catchUp: (s, w) => (w.turns.length > s.turns.length ? { ...s, turns: w.turns, pending: w.pending ?? "", done: !!w.done } : s),
});

export const SLOTS = ["prioritization", "interview", "strategy", "prd", "critique", "metrics", "experiment", "pushback", "mock"] as const;
const codec = (slot: string) => (slot === "mock" || slot === "pushback" ? chat(slot) : practice(slot)) as unknown as Codec<Synced>;

export function readLocal<S>(slot: string): S | null {
  try { return JSON.parse(localStorage.getItem(codec(slot).key) || "null"); } catch { return null; }
}
export function writeLocal(slot: string, s: object | null) {
  try { s ? localStorage.setItem(codec(slot).key, JSON.stringify(s)) : localStorage.removeItem(codec(slot).key); } catch { /* storage unavailable */ }
}

/** Names this browser, so it can tell its own save (whose reply was lost) from another device's. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem("pm-tutor.device");
    if (!id) localStorage.setItem("pm-tutor.device", (id = Math.random().toString(36).slice(2, 12)));
    return id;
  } catch { return ""; }
}

/** Put the server's copy of one slot together with this device's. */
export function merge<S extends Synced>(c: Codec<S>, local: S | null, server: Work | undefined): { next: S | null; note: Note } {
  if (!server) {
    if (!local) return { next: null, note: "" };
    if (local.graded) return { next: null, note: "" };
    if (local.rev !== undefined) return { next: null, note: "gone" }; // the server had it, so it ended elsewhere
    return { next: { ...local, dirty: true }, note: "" }; // written before syncing existed: upload it
  }
  const theirs = c.fromServer(server), taken = { ...theirs, base: c.text(theirs) };
  if (!local || c.sid(local) !== server.sid) return { next: taken, note: local && !local.graded ? "updated" : "" };
  if (server.version > (local.rev ?? 0) && server.writer !== deviceId()) {
    const base = local.base ?? c.text(c.fromServer({ ...server, draft: {} })); // never synced: compare with a blank draft
    if (!local.dirty || taken.base !== base) return { next: taken, note: "updated" };
    return { next: { ...c.catchUp(local, server), rev: server.version }, note: "" }; // only the clock moved there
  }
  const caught = c.catchUp(local, server);
  return { next: { ...caught, rev: server.version }, note: caught === local ? "" : "updated" };
}

// Saves and loads of one slot run one after another, so a save never overtakes the one before it.
const queue: Record<string, Promise<unknown>> = {};
function inTurn<T>(slot: string, job: () => Promise<T>): Promise<T> {
  const run = (queue[slot] ?? Promise.resolve()).then(job, job);
  queue[slot] = run.catch(() => {});
  return run;
}

/** Send this device's changes. "conflict" means the server has something newer. */
export const push = (slot: string): Promise<"ok" | "conflict" | "offline"> => inTurn(slot, async () => {
  const c = codec(slot), sent = readLocal<Synced>(slot);
  if (!sent?.dirty || sent.graded) return "ok";
  try {
    const version = await saveWork(slot, { sid: c.sid(sent), base: sent.rev ?? 0, writer: deviceId(), draft: c.draft(sent), meta: c.meta(sent) });
    if (version === null) return "conflict";
    const now = readLocal<Synced>(slot);
    if (now && c.sid(now) === c.sid(sent)) writeLocal(slot, { ...now, rev: version, base: c.text(sent), dirty: c.stamp(now) !== c.stamp(sent) });
    return "ok";
  } catch { return "offline"; } // stays dirty and is sent again later
});

function apply(slot: string, items: Work[], before: string | undefined): Note {
  const c = codec(slot), local = readLocal<Synced>(slot);
  if ((local ? c.sid(local) : undefined) !== before) return ""; // a new case started while we were asking
  const { next, note } = merge(c, local, items.find((w) => w.slot === slot));
  writeLocal(slot, next);
  if (note === "updated" && slot !== "mock" && slot !== "pushback") { // the last-seen time belongs to the old copy
    try { localStorage.removeItem(`pm-tutor.seen.${LEARNER}${slot === "prioritization" ? "" : `.${slot}`}`); } catch { /* storage unavailable */ }
  }
  return note;
}
const sidOf = (slot: string) => { const s = readLocal<Synced>(slot); return s ? codec(slot).sid(s) : undefined; };

/** Bring one slot up to date. Throws when the server cannot be reached; the local copy is left as it is. */
export const pull = (slot: string, live: () => boolean = () => true): Promise<Note> => inTurn(slot, async () => {
  if (!live()) return "";
  const before = sidOf(slot), items = await getWork();
  return live() ? apply(slot, items, before) : "";
});

/** Bring every slot up to date, for screens that list what is in progress. */
export async function syncAll(): Promise<void> {
  const before = SLOTS.map(sidOf), items = await getWork();
  SLOTS.forEach((slot, i) => { apply(slot, items, before[i]); if (readLocal<Synced>(slot)?.dirty) void push(slot); });
}

/** Forget a case the learner threw away, here and on the server. */
export function discard(slot: string) {
  const s = readLocal<Synced>(slot);
  if (!s) return;
  const sid = codec(slot).sid(s);
  writeLocal(slot, null);
  void inTurn(slot, () => deleteWork(slot, sid)).catch(() => {});
}

/** Run `fn` when the learner comes back to the app. */
export function useOnReturn(fn: () => void) {
  const latest = useRef(fn);
  latest.current = fn;
  useEffect(() => {
    const back = () => { if (!document.hidden) latest.current(); };
    const events = ["focus", "online"];
    events.forEach((e) => window.addEventListener(e, back));
    document.addEventListener("visibilitychange", back);
    return () => { events.forEach((e) => window.removeEventListener(e, back)); document.removeEventListener("visibilitychange", back); };
  }, []);
}

/** Sync the slot a screen is showing. `changed` is the screen's state; `live` is false while grading or
 * showing a result; `adopt` reloads the screen from localStorage. */
export function useSync(slot: string, changed: (Synced & object) | null, live: boolean, adopt: (note: Note) => void) {
  const now = useRef({ live, adopt, mounted: true });
  now.current.live = live;
  now.current.adopt = adopt;
  const show = useCallback((note: Note) => { if (now.current.mounted && now.current.live) now.current.adopt(note); }, []);
  const refresh = useCallback(async () => {
    try { show(await pull(slot, () => now.current.live)); } catch { return; /* offline: carry on with the local copy */ }
    if ((await push(slot)) === "ok") show("");
  }, [slot, show]);
  const flush = useCallback(async () => {
    const r = await push(slot);
    if (r === "conflict") await refresh();
    else if (r === "ok") show("");
  }, [slot, refresh, show]);

  const unsavedSince = useRef(0);
  useEffect(() => { // save shortly after the learner stops changing things, and every few seconds if they never do
    if (!live || !changed?.dirty) { unsavedSince.current = 0; return; }
    unsavedSince.current ||= Date.now();
    const wait = Math.max(0, Math.min(800, unsavedSince.current + 3000 - Date.now()));
    const t = setTimeout(() => { unsavedSince.current = 0; void flush(); }, wait);
    return () => clearTimeout(t);
  }, [changed, live, flush]);

  useEffect(() => {
    now.current.mounted = true;
    // after a tick, so a clock that pauses itself on leaving is saved paused
    const leave = () => { setTimeout(() => void push(slot), 0); };
    const hidden = () => { if (document.hidden) leave(); };
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", leave);
    // now.current is a plain value, not a DOM node: the latest one is the one to read here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => { now.current.mounted = false; document.removeEventListener("visibilitychange", hidden); window.removeEventListener("pagehide", leave); void push(slot); };
  }, [slot]);
  useOnReturn(() => void refresh());
}
