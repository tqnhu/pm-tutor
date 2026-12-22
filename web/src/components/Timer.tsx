import { clockText, MAX_SECONDS } from "../timer";
import { Label } from "./ui";

const Icon = ({ d, children }: { d?: string; children?: React.ReactNode }) =>
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d ? <path d={d} /> : children}</svg>;
const Pause = () => <Icon><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></Icon>;
const Play = () => <Icon d="M7 5v14l12-7z" />;
const Stopwatch = ({ off }: { off?: boolean }) => <Icon><circle cx="12" cy="13" r="8" /><path d={off ? "M12 9v4l2 2M9 2h6M3 3l18 18" : "M12 9v4l2 2M9 2h6"} /></Icon>;

type Props = {
  label: string; secs: number; suggestedMin: number; paused: boolean; auto: boolean; stopped: boolean; off: boolean;
  onToggle: () => void; onOff: (v: boolean) => void;
};

/** The timer row: a pill with the time and a bar that fills to the suggested time, a pause/play button and a
 * button that turns timer mode off. With the timer off, only the button to turn it back on is left. */
export default function Timer({ label, secs, suggestedMin, paused, auto, stopped, off, onToggle, onOff }: Props) {
  const suggested = suggestedMin * 60;
  const over = secs > suggested;
  const pct = Math.min(100, Math.round((secs / suggested) * 100));
  const action = stopped ? "Restart timer" : paused ? "Resume timer" : "Pause timer";
  const state = stopped ? `stopped at ${MAX_SECONDS / 60} minutes` : paused ? (auto ? "paused automatically, you were away" : "paused") : "running";
  return <div className="trow">
    <Label>{label}</Label>
    {off
      ? <button className="ibtn solo" aria-label="Turn the timer on" title="Turn the timer on" onClick={() => onOff(false)}><Stopwatch /></button>
      : <span className={`tmr${over ? " warn" : ""}${paused && !stopped ? " paused" : ""}`} role="group" aria-label={`Timer, ${clockText(secs)} of ${suggestedMin} minutes suggested, ${state}`}>
          <span className="tdot" aria-hidden="true" />
          <span className="ttime" aria-hidden="true">{clockText(secs)}{stopped ? "+" : ""}</span>
          <span className="tbar" aria-hidden="true"><i style={{ width: `${pct}%` }} /><em className="t0">0</em><em className="t1">{suggestedMin}</em></span>
          <button className="ibtn" aria-label={action} title={action} onClick={onToggle}>{paused ? <Play /> : <Pause />}<span className="plab" aria-hidden="true">{paused ? "Resume" : "Pause"}</span></button>
          <button className="ibtn" aria-label="Turn the timer off" title="Turn the timer off" onClick={() => onOff(true)}><Stopwatch off /></button>
        </span>}
  </div>;
}
