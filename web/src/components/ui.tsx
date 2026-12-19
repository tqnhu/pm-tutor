import { ReactNode } from "react";
export const Squiggle = ({ w = 36 }: { w?: number }) => {
  const n = Math.max(2, Math.floor(w / 10));
  const d = "M0 5" + " q2.5 -5 5 0 t5 0".repeat(n);
  return <svg width={w} height="8" viewBox={`0 0 ${w} 8`} aria-hidden="true" style={{ display: "block" }}><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>;
};
export const Bar = ({ pct }: { pct: number }) => <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></div>;
export const Pill = ({ children, live }: { children: ReactNode; live?: boolean }) => <span className={"pill" + (live ? " live" : "")}>{children}</span>;
export const Link = ({ children, onClick }: { children: string; onClick?: () => void }) => <button className="link" onClick={onClick}>{children}<Squiggle w={children.length * 8} /></button>;
export const Title = ({ title, sub }: { title: string; sub?: string }) => <div><h1>{title}</h1>{sub && <p className="aside">{sub}</p>}</div>;
