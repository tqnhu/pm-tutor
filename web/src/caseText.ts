/** Reads a case's own wording to lay it out. Nothing here writes new text: every sentence, name and figure shown
 *  comes from the case, so a case that does not fit a pattern simply shows as plain sentences. */
export type Block = { who: string; text: string };
export type Share = { label: string; pct: number };

export const sentences = (t = ""): string[] => t.split(/(?<=[.?!])\s+(?=[A-Z0-9"'“])/).map((s) => s.trim()).filter(Boolean);

// Only a sentence that opens with its actor gets a drawing, so a passing mention does not invent a person.
const ACTORS: [RegExp, string][] = [
  [/^(a|one|another) (rival|competitor)\b/i, "A rival"],
  [/^(our|the) sales( team)?\b|^sales\b/i, "Sales team"],
  [/^(our |the )?support( team)?\b(?! tickets)/i, "Support team"],
  [/^(our |the )?(engineering|engineers)\b/i, "Engineering"],
  [/^a team\b/i, "A team"],
  [/^the team\b/i, "The team"],
  [/^(half of )?(the )?visitors\b|^half of visitors\b/i, "Visitors"],
  [/^(about |only )?(\d+(\.\d+)?% of )?(our |the )?customers\b|^(two|three|four|five|six|several|many|some) customers\b/i, "Customers"],
];
export const actor = (sentence: string): string => ACTORS.find(([re]) => re.test(sentence))?.[1] ?? "";

export const blocks = (text?: string): Block[] => sentences(text).map((s) => ({ who: actor(s), text: s }));

const VERSUS = /(\d+(?:\.\d+)?)%\s+(?:versus|vs\.?|against|compared (?:with|to))\s+(\d+(?:\.\d+)?)%/i;
/** Two figures the case sets against each other. Named only when the sentence names both sides. */
export function versus(text = ""): Share[] {
  for (const s of sentences(text)) {
    const m = VERSUS.exec(s);
    if (!m) continue;
    const names = s.match(/\b(?:variant|version|group|plan) [A-Z0-9]\b/gi) ?? [];
    const label = (i: number) => (names.length === 2 ? names[i]!.replace(/^./, (c) => c.toUpperCase()) : "");
    return [{ label: label(0), pct: Number(m[1]) }, { label: label(1), pct: Number(m[2]) }];
  }
  return [];
}

/** Single percentages, each with the clause that states it. */
export function shares(text = ""): Share[] {
  return sentences(text).filter((s) => !VERSUS.test(s)).flatMap((s) => s.split(/,\s+|\s+and\s+(?=[^%]*%)/)).flatMap((clause) => {
    const found = clause.match(/\d+(?:\.\d+)?(?=%)/g);
    return found?.length === 1 && Number(found[0]) <= 100 ? [{ label: clause.replace(/[.?!]$/, ""), pct: Number(found[0]) }] : [];
  });
}

/** The time each item takes, only when every item states one in the same unit, so the bars compare like with like. */
export function efforts(items: { name: string; detail: string }[]): { name: string; value: number; unit: string }[] {
  const found = items.map((it) => {
    const m = [...it.detail.matchAll(/(\d+(?:\.\d+)?)[ -](day|week|month)s?\b(?! of (?:data|use))/gi)];
    const last = /\btakes?\s+(\d+(?:\.\d+)?)[ -](day|week|month)s?\b/i.exec(it.detail) ?? (m.length === 1 ? m[0] : null);
    return last ? { name: it.name, value: Number(last[1]), unit: last[2]!.toLowerCase() } : null;
  });
  return found.length > 1 && found.every((f) => f && f.unit === found[0]!.unit) ? (found as { name: string; value: number; unit: string }[]) : [];
}

/** The name an interview introduces, such as "Dana" in "Dana, 38, two kids". */
export const personName = (intro = ""): string => /^([A-Z][a-z]+)\b(?=,| is\b| has\b| works\b| runs\b)/.exec(intro.trim())?.[1] ?? "";
