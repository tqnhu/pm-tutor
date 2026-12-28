import { useEffect, useId, useRef, useState } from "react";

/** The round account icon and the menu behind it: who is signed in, the week's sessions, Sign out and Delete account. */
export default function AccountMenu({ name, week, out, onDelete, className = "" }: { name: string; week: number | null; out: (() => Promise<void>) | null; onDelete?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const initial = (name.trim()[0] || "S").toUpperCase();
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return <div className={`acct ${className}`} ref={root}>
    <button ref={btn} type="button" className="avatar acctbtn" aria-label="Account menu" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>{initial}</button>
    {open && <div id={id} className="acctmenu" role="menu" aria-label="Account">
      <div className="acctwho"><span className="label">Signed in as</span><b className="serif">{name.trim() || "You"}</b>{!!week && <span>{week} session{week === 1 ? "" : "s"} this week</span>}</div>
      {out && <button type="button" role="menuitem" className="acctout" autoFocus onClick={() => { setOpen(false); void out(); }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" /></svg>Sign out</button>}
      {onDelete && <div className="acctsep"><button type="button" role="menuitem" className="acctout acctdel" onClick={() => { setOpen(false); onDelete(); }}>Delete account and data</button></div>}
    </div>}
  </div>;
}
