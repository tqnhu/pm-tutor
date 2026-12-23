import { Squiggle } from "../../components/ui";

export default function TabBar<T extends string>({ tabs, tab, go }: { tabs: readonly T[]; tab: T; go: (t: T) => void }) {
  return <nav className="tabbar" aria-label="Main">
    {tabs.map((t) => <button key={t} className="tab" aria-current={t === tab ? "page" : undefined} onClick={() => go(t)}>{t === "Interview prep" ? "Interview" : t}{t === tab && <Squiggle />}</button>)}
  </nav>;
}
