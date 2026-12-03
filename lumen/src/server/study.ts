// One-shot Claude tasks: lesson plans, study guides, flashcards, quizzes, grading, definitions.
import fs from "node:fs";
import { eq, desc } from "drizzle-orm";
import { nanoid } from "nanoid";
import { askJson, askClaude, type ImageBlock } from "./claude";
import { getDb, schema } from "./db";
import { newCard } from "@/shared/fsrs";
import { guessSubject, type PlanStep, type SubjectKey } from "@/shared/subjects";

type Upload = typeof schema.uploads.$inferSelect;

function materials(uploads: Upload[]) {
  const images: ImageBlock[] = [];
  const documents: { name: string; text: string }[] = [];
  for (const u of uploads) {
    if (u.mime.startsWith("image/")) {
      try {
        images.push({ mediaType: u.mime as any, data: fs.readFileSync(u.path).toString("base64") });
      } catch {}
    } else if (u.extractedText) documents.push({ name: u.filename, text: u.extractedText.slice(0, 40_000) });
  }
  return { images, documents };
}

export async function proposePlan(input: { topic: string; level: string; goal: string; style: string; mode?: string; uploads: Upload[] }) {
  const { images, documents } = materials(input.uploads);
  const res = await askJson<{ title: string; subject: SubjectKey; steps: PlanStep[] }>(
    `Design a 1:1 whiteboard tutoring lesson.
Student request: "${input.topic || "(see attached material)"}"
Level: ${input.level}. Goal: ${input.goal}. Preferred style: ${input.style}.${input.mode === "missed_class" ? "\nThe student MISSED A CLASS; the request/material describes what was covered. Build a tailored catch-up mini-lesson." : ""}${input.mode === "homework" ? "\nThis is homework help on the specific problem(s) shown: plan around solving them together, not a generic lesson." : ""}
${images.length || documents.length ? "Base the plan on the attached material, following its order and notation." : ""}
Return JSON: {"title": short lesson title (max 6 words), "subject": one of math|physics|chemistry|biology|economics|cs|history|english|other, "steps": 3 to 8 items of {"title": short step title, "minutes": integer estimate, "why": one short line on why this matters}}.
Never reveal answers or intermediate results in step titles or "why" lines: the student will solve it themselves.`,
    { images, documents, effort: "low" },
  );
  const subject = (["math", "physics", "chemistry", "biology", "economics", "cs", "history", "english", "other"] as const).includes(res.subject) ? res.subject : guessSubject(input.topic);
  const steps = (res.steps ?? []).slice(0, 8).map((s) => ({ title: String(s.title), minutes: Math.max(1, Math.round(Number(s.minutes) || 5)), why: String(s.why ?? "") }));
  return { title: res.title || input.topic.slice(0, 48) || "New lesson", subject, steps };
}

export async function generateStudyGuide(lessonId: string) {
  const db = getDb();
  const lesson = db.select().from(schema.lessons).where(eq(schema.lessons.id, lessonId)).get();
  if (!lesson) throw new Error("not found");
  const msgs = db.select().from(schema.messages).where(eq(schema.messages.lessonId, lessonId)).orderBy(schema.messages.id).all();
  const board = db.select().from(schema.boardObjects).where(eq(schema.boardObjects.lessonId, lessonId)).all().filter((o) => o.author === "tutor" && !o.deletedAt);
  const boardText = board
    .map((o) => {
      const d = o.data as any;
      return o.type === "math" ? `$${d.latex}$` : o.type === "text" ? d.text : o.type === "steps" ? d.steps.map((s: any) => s.latex ?? s.text).join(" → ") : "";
    })
    .filter(Boolean)
    .join("\n");
  const transcript = msgs.map((m) => `${m.role === "user" ? "Student" : "Tutor"}: ${m.text}`).join("\n").slice(-30_000);
  const guide = await askJson<{
    summary: string;
    keyIdeas: string[];
    formulas: { latex: string; meaning: string }[];
    workedExample: { problem: string; steps: string[] };
    commonMistakes: string[];
    flashcards: { front: string; back: string }[];
    nextUp: string;
  }>(
    `Write a concise study guide for this tutoring lesson: "${lesson.title}".
Transcript:
${transcript || "(none)"}
Board content:
${boardText || "(none)"}
Return JSON: {"summary": 2-3 sentences, "keyIdeas": 3-6 short strings, "formulas": [{"latex": LaTeX, "meaning": short}], "workedExample": {"problem": string (may include $LaTeX$), "steps": strings (may include $LaTeX$)}, "commonMistakes": 2-4 strings, "flashcards": exactly 5 {"front","back"} (may include $LaTeX$), "nextUp": one sentence suggestion}.`,
    { effort: "low" },
  );
  db.insert(schema.studyGuides).values({ lessonId, content: guide, createdAt: Date.now() }).onConflictDoUpdate({ target: schema.studyGuides.lessonId, set: { content: guide, createdAt: Date.now() } }).run();
  // Save the 5 flashcards (avoid duplicates on regenerate).
  const existing = new Set(db.select().from(schema.flashcards).where(eq(schema.flashcards.lessonId, lessonId)).all().map((c) => c.front));
  for (const f of guide.flashcards ?? []) {
    if (existing.has(f.front)) continue;
    const c = newCard();
    db.insert(schema.flashcards).values({ id: nanoid(10), lessonId, subject: lesson.subject, front: f.front, back: f.back, due: c.due, createdAt: Date.now() }).run();
  }
  db.update(schema.lessons).set({ status: "completed", updatedAt: Date.now() }).where(eq(schema.lessons.id, lessonId)).run();
  return guide;
}

export type QuizQuestion =
  | { kind: "mcq"; prompt: string; choices: string[]; answer: number; explanation: string }
  | { kind: "short"; prompt: string; answer: string; explanation: string }
  | { kind: "board"; prompt: string; answer: string; explanation: string };

export async function generateQuiz(opts: { lessonId?: string; topic?: string; count?: number }) {
  const db = getDb();
  let material = opts.topic ?? "";
  let subject = "other";
  if (opts.lessonId) {
    const lesson = db.select().from(schema.lessons).where(eq(schema.lessons.id, opts.lessonId)).get();
    const guide = db.select().from(schema.studyGuides).where(eq(schema.studyGuides.lessonId, opts.lessonId)).get();
    const msgs = db.select().from(schema.messages).where(eq(schema.messages.lessonId, opts.lessonId)).orderBy(desc(schema.messages.id)).limit(40).all();
    subject = lesson?.subject ?? "other";
    material = `Lesson: ${lesson?.title}\n${guide ? JSON.stringify(guide.content) : msgs.reverse().map((m) => m.text).join("\n")}`;
  }
  const mistakes = db.select().from(schema.mistakes).where(eq(schema.mistakes.subject, subject)).limit(5).all();
  const n = opts.count ?? 6;
  const res = await askJson<{ questions: QuizQuestion[] }>(
    `Create a ${n}-question quiz on this material. Mix kinds: about half "mcq" (4 choices, answer = index), some "short" (short text answer), and 1-2 "board" (a problem the student solves by hand on a whiteboard; answer = the final answer and key steps). Use $LaTeX$ for math. ${mistakes.length ? `Include a question targeting these past mistakes: ${mistakes.map((m) => m.pattern).join("; ")}.` : ""}
Material:
${material.slice(0, 20_000)}
Return JSON: {"questions": [{"kind": "mcq"|"short"|"board", "prompt": string, "choices"?: string[], "answer": number|string, "explanation": string}]}`,
    { effort: "low" },
  );
  const id = nanoid(10);
  db.insert(schema.quizAttempts).values({ id, lessonId: opts.lessonId ?? null, questions: res.questions, createdAt: Date.now() }).run();
  return { id, questions: res.questions };
}

export async function gradeAnswer(q: QuizQuestion, answer: string, image?: ImageBlock) {
  if (q.kind === "mcq") {
    const correct = Number(answer) === q.answer;
    return { correct, score: correct ? 1 : 0, feedback: correct ? "Correct. " + q.explanation : `Not quite. ${q.explanation}` };
  }
  const res = await askJson<{ correct: boolean; score: number; feedback: string }>(
    `Grade a student's answer like a kind, precise tutor.
Question: ${q.prompt}
Reference answer: ${q.answer}
${image ? "The student's handwritten work is in the image." : `Student answer: ${answer}`}
Return JSON {"correct": boolean, "score": 0..1 (partial credit allowed), "feedback": 1-3 sentences: what was right, the first error if any (as a question that helps them see it), may include $LaTeX$}.`,
    { images: image ? [image] : [], effort: "low" },
  );
  return res;
}

export async function defineTerm(term: string, context?: string) {
  const text = await askClaude(`Define "${term}" for a student in one or two plain sentences${context ? ` (context: ${context.slice(0, 300)})` : ""}. No preamble.`, { effort: "low" });
  return text.trim();
}

/** Turn a selection on the board into a flashcard. */
export async function cardFromSelection(input: { description: string; image?: ImageBlock; topic?: string }) {
  return askJson<{ front: string; back: string }>(
    `A student selected this part of their whiteboard lesson${input.topic ? ` on "${input.topic}"` : ""} and wants a flashcard from it.\nSelected objects:\n${input.description.slice(0, 3000)}\n\nWrite ONE flashcard that tests the key idea (not trivia). Use $...$ for math. Reply with JSON only: {"front": "...", "back": "..."}`,
    { images: input.image ? [input.image] : [], effort: "low" },
  );
}
