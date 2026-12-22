const Svg = ({ children }: { children: React.ReactNode }) => <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">{children}</svg>;
const MIC = <Svg><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></Svg>;
const STOP = <Svg><rect x="6" y="6" width="12" height="12" rx="2" /></Svg>;
const PLAY = <Svg><path d="M7 5v14l12-7z" /></Svg>;
const SPK = <Svg><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /></Svg>;
const SPK_OFF = <Svg><path d="M4 9v6h4l5 4V5L8 9H4z" /><path d="M17 9l5 6M22 9l-5 6" /></Svg>;

export const ReadAloudToggle = ({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) =>
  <button type="button" className={"sp" + (on ? " on" : "")} aria-pressed={on} onClick={() => onChange(!on)}>
    {on ? SPK : SPK_OFF}<span className="sptxt">Read questions aloud: {on ? "on" : "off"}</span></button>;

/** Sits under a question: replay it, or stop it while it is being read. */
export const ReadControl = ({ speaking, onPlay, onStop }: { speaking: boolean; onPlay: () => void; onStop: () => void }) =>
  <div className="rd">
    {speaking
      ? <><span className="wave" aria-hidden="true"><b /><b /><b /><b /><b /></span><span className="note2">Reading aloud…</span>
          <button type="button" className="vbtn" aria-label="Stop reading" title="Stop reading" onClick={onStop}>{STOP}</button></>
      : <><button type="button" className="vbtn" aria-label="Read this question again" title="Read it again" onClick={onPlay}>{PLAY}</button>
          <span className="note2">Read it again</span></>}
  </div>;

export const MicButton = ({ listening, onStart, onStop, label = "Answer by voice" }: { listening: boolean; onStart: () => void; onStop: () => void; label?: string }) =>
  <button type="button" className={"vbtn" + (listening ? " rec" : "")} aria-label={listening ? "Stop recording" : label} title={listening ? "Stop recording" : label} onClick={listening ? onStop : onStart}>
    {listening ? STOP : MIC}</button>;
