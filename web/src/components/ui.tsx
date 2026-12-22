import { ReactNode } from "react";
export const Squiggle = ({ w = 36 }: { w?: number }) => {
  const n = Math.max(2, Math.floor(w / 10));
  const d = "M0 5" + " q2.5 -5 5 0 t5 0".repeat(n);
  return <svg width={w} height="8" viewBox={`0 0 ${w} 8`} aria-hidden="true" style={{ display: "block" }}><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
};
export const Bar = ({ pct }: { pct: number }) => <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>;
export const Pill = ({ children, live, className = "" }: { children: ReactNode; live?: boolean; className?: string }) => <span className={"pill" + (live ? " live" : "") + (className ? " " + className : "")}>{children}</span>;
export const Link = ({ children, onClick }: { children: string; onClick?: () => void }) => <button className="link" onClick={onClick}>{children}<Squiggle w={children.length * 8} /></button>;
export const Title = ({ title, sub }: { title: string; sub?: string }) => <div><h1>{title}</h1>{sub && <p className="aside">{sub}</p>}</div>;
/** The one thing the learner is being asked to do, set apart from the brief. */
export const TaskCard = ({ children, label = "Your task" }: { children: ReactNode; label?: string }) =>
  <div className="taskcard"><span className="label green">{label}</span><span className="serif">{children}</span></div>;
export const Label = ({ children }: { children: ReactNode }) => <span className="label">{children}</span>;

/** Pen-line squiggle on a butter circle (butter only ever sits behind a line drawing). */
export const LogoMark = ({ size = 34 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ display: "block", flex: "none" }}><circle cx="32" cy="32" r="29" fill="var(--color-butter)" /><path d="M12 42C17 30 23 30 27 38S36 44 41 32S47 23 52 21" fill="none" stroke="var(--color-ink)" strokeWidth="4.5" strokeLinecap="round" /></svg>;
export const Logo = ({ onClick }: { onClick?: () => void }) => <button className="logo" onClick={onClick} aria-label="PM Tutor, home"><LogoMark />PM Tutor</button>;
export const Doodle = () => <span className="doodle" aria-hidden="true"><svg width="64" height="64" viewBox="0 0 64 64"><path d="M12 44c6-3 8-14 14-14s5 9 12 9 7-14 14-18M44 14l8 3-3 8" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg></span>;
export const Check = () => <svg width="20" height="20" viewBox="0 0 22 22" aria-hidden="true"><path d="M3 12l5 5L19 5" fill="none" stroke="var(--color-green)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** Read the case, Rank and explain, Get feedback. `at` is the 1-based current step. */
export const Steps = ({ at, labels }: { at: number; labels: [string, string, string] }) => <ol className="steps" aria-label="Progress through this case">
  {labels.map((l, i) => <li key={l} className={i + 1 < at ? "done" : i + 1 > at ? "todo" : ""} aria-current={i + 1 === at ? "step" : undefined}>{i + 1 < at && <Check />}{i + 1 === at ? `${i + 1} · ${l}` : i + 1 > at ? `${i + 1} · ${l}` : l}</li>)}
</ol>;
