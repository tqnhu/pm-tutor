import { useCallback, useEffect, useRef, useState } from "react";

/** Browser speech: recognition (Chrome, Edge, Safari) and synthesis. Nothing here touches the server. */
type Alt = { transcript: string };
type Res = { isFinal: boolean; 0: Alt };
type Ev = { resultIndex: number; results: ArrayLike<Res> };
type Rec = { lang: string; continuous: boolean; interimResults: boolean; onresult: ((e: Ev) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start(): void; stop(): void; abort(): void };
type RecCtor = new () => Rec;

const recCtor = (): RecCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
export const canListen = () => typeof window !== "undefined" && recCtor() !== null;
export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

/** Add a spoken chunk to what is already written, with one space between them. */
export const join = (a: string, b: string) => { const x = a.trimEnd(), y = b.trim(); return !y ? a : x ? `${x} ${y}` : y; };

const ERRORS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser's address bar, or type your answer.",
  "service-not-allowed": "The microphone is blocked. Allow it in your browser's address bar, or type your answer.",
  "audio-capture": "No microphone was found. Plug one in, or type your answer.",
  network: "Speech recognition needs a connection. Try again, or type your answer.",
};

/** Dictation into a text box. `onFinal` gets each sentence the browser is sure of; `interim` is the part still being worked out. */
export function useDictation(onFinal: (text: string) => void) {
  const supported = canListen();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Rec | null>(null);
  const cb = useRef(onFinal);
  cb.current = onFinal;

  const stop = useCallback(() => { rec.current?.stop(); }, []);
  const start = useCallback(() => {
    const C = recCtor();
    if (!C || rec.current) return;
    if (canSpeak()) window.speechSynthesis.cancel(); // the mic must not hear the interviewer
    const r = new C();
    r.lang = document.documentElement.lang || navigator.language || "en-US";
    r.continuous = true; r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) cb.current(t); else live += t;
      }
      setInterim(live);
    };
    r.onerror = (e) => { if (e.error !== "no-speech" && e.error !== "aborted") setError(ERRORS[e.error] ?? "Speech recognition stopped. You can try again or type."); };
    r.onend = () => { rec.current = null; setListening(false); setInterim(""); };
    rec.current = r; setError(""); setListening(true);
    try { r.start(); } catch { rec.current = null; setListening(false); }
  }, []);
  useEffect(() => () => { rec.current?.abort(); }, []);
  return { supported, listening, interim, error, start, stop };
}

const PREF = (lid: string) => `pm-tutor.readaloud.${lid}`;
/** Read the interviewer's questions aloud. The choice is remembered per browser; it starts off. */
export function useReadAloud(lid: string) {
  const supported = canSpeak();
  const [on, setOnState] = useState(() => { try { return localStorage.getItem(PREF(lid)) === "1"; } catch { return false; } });
  const [speaking, setSpeaking] = useState(false);
  const stop = useCallback(() => { if (canSpeak()) window.speechSynthesis.cancel(); setSpeaking(false); }, []);
  const say = useCallback((text: string) => {
    if (!canSpeak() || !text.trim()) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = document.documentElement.lang || navigator.language || "en-US";
    u.onstart = () => setSpeaking(true);
    u.onend = u.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(u);
  }, []);
  const setOn = useCallback((v: boolean) => {
    setOnState(v);
    try { localStorage.setItem(PREF(lid), v ? "1" : "0"); } catch { /* storage unavailable */ }
    if (!v) stop();
  }, [lid, stop]);
  useEffect(() => () => { if (canSpeak()) window.speechSynthesis.cancel(); }, []);
  return { supported, on, setOn, speaking, say, stop };
}
