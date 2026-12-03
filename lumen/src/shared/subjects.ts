export type SubjectKey = "math" | "physics" | "chemistry" | "biology" | "economics" | "cs" | "history" | "english" | "other";

export const SUBJECTS: { key: SubjectKey; label: string; color: string; ink: string; emoji: string }[] = [
  { key: "math", label: "Math", color: "var(--subj-math)", ink: "#3B6FD8", emoji: "∑" },
  { key: "physics", label: "Physics", color: "var(--subj-physics)", ink: "#C98A16", emoji: "⚛" },
  { key: "chemistry", label: "Chemistry", color: "var(--subj-chem)", ink: "#1C9C8A", emoji: "⌬" },
  { key: "biology", label: "Biology", color: "var(--subj-bio)", ink: "#3F9B4F", emoji: "❦" },
  { key: "economics", label: "Economics", color: "var(--subj-econ)", ink: "#D05A7A", emoji: "↗" },
  { key: "cs", label: "Computer Science", color: "var(--subj-cs)", ink: "#56657A", emoji: "</>" },
  { key: "history", label: "History", color: "var(--subj-history)", ink: "#A88655", emoji: "⌛" },
  { key: "english", label: "English", color: "var(--subj-english)", ink: "#8C4F9E", emoji: "❝" },
  { key: "other", label: "Other", color: "var(--subj-other)", ink: "#6B6A70", emoji: "✦" },
];

export const subjectOf = (k?: string | null) => SUBJECTS.find((s) => s.key === k) ?? SUBJECTS[SUBJECTS.length - 1];

export const LEVELS = ["Middle school", "High school", "AP / IB", "Undergraduate", "Graduate"] as const;
export const GOALS = [
  { key: "understand", label: "Understand it" },
  { key: "homework", label: "Homework help" },
  { key: "test", label: "Test prep" },
  { key: "review", label: "Quick review" },
] as const;
export const STYLES = [
  { key: "visual", label: "Visual-heavy" },
  { key: "socratic", label: "Socratic" },
  { key: "concise", label: "Concise" },
  { key: "stepwise", label: "Step-by-step" },
  { key: "eli5", label: "ELI5" },
] as const;
export const PACES = ["slow", "normal", "fast"] as const;

export interface PlanStep {
  title: string;
  minutes: number;
  why: string;
}

export interface LessonOptions {
  level: string;
  goal: string;
  style: string;
  pace: "slow" | "normal" | "fast";
  voice: boolean;
  mode?: "normal" | "missed_class" | "homework" | "practice" | "test";
}

/** Light keyword-based subject guess used before Claude replies. */
export function guessSubject(text: string): SubjectKey {
  const t = text.toLowerCase();
  const has = (...w: string[]) => w.some((x) => t.includes(x));
  if (has("derivative", "integral", "equation", "algebra", "calculus", "geometry", "triangle", "fraction", "matrix", "probability", "x^2", "solve for", "polynomial", "limit", "trig")) return "math";
  if (has("force", "velocity", "newton", "momentum", "energy", "circuit", "quantum", "gravity", "acceleration", "wave")) return "physics";
  if (has("molecule", "reaction", "acid", "mole", "bond", "chemical", "organic", "periodic", "electron config")) return "chemistry";
  if (has("cell", "dna", "photosynth", "evolution", "protein", "mitosis", "gene", "enzyme", "organism")) return "biology";
  if (has("supply", "demand", "market", "inflation", "gdp", "elastic", "econom", "monopoly")) return "economics";
  if (has("algorithm", "code", "python", "javascript", "recursion", "array", "big o", "data structure", "program")) return "cs";
  if (has("war", "revolution", "empire", "century", "history", "treaty", "dynasty")) return "history";
  if (has("essay", "poem", "novel", "shakespeare", "grammar", "literature", "thesis", "metaphor")) return "english";
  return "other";
}
