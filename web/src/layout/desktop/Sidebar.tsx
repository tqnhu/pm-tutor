import { Fragment, type ReactNode } from "react";
import { PRACTICE_KINDS, type PracticeKind } from "../../api";
import { NAV_ICONS } from "../../components/icons";
import { Logo } from "../../components/ui";

type Props<T> = { tabs: readonly T[]; tab: T; kind: PracticeKind | null; go: (t: T) => void; openKind: (k: PracticeKind | null) => void; account: ReactNode };
/** The case types sit under Practice, so a case needs no back link. "Practice" itself opens the list. */
export default function Sidebar<T extends keyof typeof NAV_ICONS>({ tabs, tab, kind, go, openKind, account }: Props<T>) {
  return <header className="topbar">
    <Logo onClick={() => go("Today" as T)} />
    <nav className="topnav" aria-label="Main">
      {tabs.map((t) => <Fragment key={t}>
        <button aria-current={t === tab ? "page" : undefined} onClick={() => { if (t === "Practice") openKind(null); go(t); }}>{NAV_ICONS[t]}{t}</button>
        {t === "Practice" && <div className="subnav" role="group" aria-label="Practice case types">
          {PRACTICE_KINDS.map(({ id, label }) =>
            <button key={id} aria-current={tab === "Practice" && kind === id ? "page" : undefined} onClick={() => { openKind(id); go("Practice" as T); }}>{label}</button>)}
        </div>}
      </Fragment>)}
    </nav>
    {account}
  </header>;
}
