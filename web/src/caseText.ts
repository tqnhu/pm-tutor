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

const WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const amount = (w: string): number => (/^\d+$/.test(w) ? Number(w) : WORDS.indexOf(w.toLowerCase()) + 1);
const NUMBER = `\\d+|${WORDS.join("|")}`;

/** The case's sentences, keeping its own line breaks as breaks between them. */
export const lines = (text = ""): Block[] => text.split(/\n+/).flatMap(blocks);

// A figure with the word that says what it counts. Digits inside a name such as "Q3" or "B2B" are left alone.
const FIGURE = new RegExp(`\\b\\d[\\d,]*(?:\\.\\d+)?(?![A-Za-z])%?(?:[ -](?:dollars?|weeks?|days?|months?|tickets?)\\b)?|\\b(?:${WORDS.join("|")})[ -](?:weeks?|days?|months?|customers|engineers|kids|fields|(?:lost |open )?deals)\\b`, "gi");
/** A sentence cut at its figures; the odd-numbered pieces are the figures. */
export function figureParts(sentence: string): string[] {
  const out: string[] = [];
  let from = 0;
  for (const m of sentence.matchAll(FIGURE)) { out.push(sentence.slice(from, m.index), m[0]); from = m.index! + m[0].length; }
  return [...out, sentence.slice(from)];
}

/** A short stretch of time, drawn as one block for each unit. Long ones ("90 days") are left as text. */
export function duration(sentence: string): { value: number; unit: string } | null {
  const m = new RegExp(`\\b(${NUMBER})[ -](day|week|month)s?\\b`, "i").exec(sentence);
  const value = m ? amount(m[1]!) : 0;
  return m && value >= 1 && value <= 14 ? { value, unit: m[2]!.toLowerCase() } : null;
}

/** People, deals and tickets a sentence counts, few enough to draw one mark each. "Under 5 people" is a limit, not a count. */
export function counts(sentence: string): { value: number; what: string; person: boolean }[] {
  const re = new RegExp(`(?<!\\b(?:under|over|than|to) )\\b(${NUMBER}) ((?:lost |open )?(?:customers|engineers|kids|deals|tickets))\\b`, "gi");
  return [...sentence.matchAll(re)].flatMap((m) => {
    const value = amount(m[1]!), person = !/tickets/i.test(m[2]!);
    return value >= 2 && value <= (person ? 6 : 30) ? [{ value, what: m[2]!.toLowerCase(), person }] : [];
  });
}
