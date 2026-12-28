import data from "./lessons.json";
import type { PracticeKind } from "../api";

export type Lesson = {
  id: string; title: string; area: string; practise: PracticeKind | "mock"; minutes: number; tagline: string;
  steps: { name: string; text: string }[]; formula?: string; example: string[];
  skills: { id: string; name: string; weak: string; strong: string }[]; watch: string; source?: string;
};
export type Term = { name: string; definition: string; lesson?: string };

export const LESSONS = data.lessons as Lesson[];
export const GLOSSARY: Term[] = data.glossary;
export const lessonById = (id: string) => LESSONS.find((l) => l.id === id);
export const lessonForSkill = (skill: string) => LESSONS.find((l) => l.skills.some((s) => s.id === skill));
/** A score this low, out of 5, links to its lesson. */
export const WEAK_SCORE = 3;
/** A practised skill below this mastery is marked in the library. */
export const WEAK_MASTERY = 50;
