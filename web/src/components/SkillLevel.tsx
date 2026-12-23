import { Skill } from "../api";

/** Five steps of 20% mastery each. Nothing is filled for a skill that has not been practised. */
export const level = (s: Skill) => (s.evidence > 0 ? Math.min(5, Math.floor(s.mastery / 20) + 1) : 0);

export default function SkillLevel({ s }: { s: Skill }) {
  const n = level(s);
  return <span className="lvl"><span>{s.name}</span><span className="pips" role="img" aria-label={n ? `Level ${n} of 5` : "Not started"}>
    {[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= n ? "on" : ""} />)}</span></span>;
}
