import { sqliteTable, text, integer, real } from "drizzle-orm/sqlite-core";

export const profile = sqliteTable("profile", {
  id: integer("id").primaryKey(),
  name: text("name").notNull().default(""),
  grade: text("grade").notNull().default("High school"),
  style: text("style").notNull().default("stepwise"),
  settings: text("settings", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  learnerNotes: text("learner_notes").notNull().default(""), // what explanations worked
});

export const lessons = sqliteTable("lessons", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  subject: text("subject").notNull().default("other"),
  topic: text("topic").notNull().default(""),
  plan: text("plan", { mode: "json" }).$type<{ title: string; minutes: number; why: string }[]>().notNull().default([]),
  options: text("options", { mode: "json" }).$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("planned"), // planned | active | completed
  currentStep: integer("current_step").notNull().default(0),
  completedSteps: text("completed_steps", { mode: "json" }).$type<number[]>().notNull().default([]),
  sdkSessionId: text("sdk_session_id"),
  thumbnail: text("thumbnail"),
  pages: integer("pages").notNull().default(1),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  minutes: real("minutes").notNull().default(0),
});

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lessonId: text("lesson_id").notNull(),
  role: text("role").notNull(), // user | tutor | system
  text: text("text").notNull(),
  spoken: integer("spoken", { mode: "boolean" }).notNull().default(false),
  interrupted: integer("interrupted", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at").notNull(),
});

export const boardObjects = sqliteTable("board_objects", {
  id: text("id").notNull(),
  lessonId: text("lesson_id").notNull(),
  page: integer("page").notNull().default(0),
  author: text("author").notNull(),
  type: text("type").notNull(),
  bbox: text("bbox", { mode: "json" }).$type<{ x: number; y: number; w: number; h: number }>().notNull(),
  data: text("data", { mode: "json" }).notNull(),
  createdAt: integer("created_at").notNull(),
  deletedAt: integer("deleted_at"),
  duration: integer("duration"),
});

export const boardSnapshots = sqliteTable("board_snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  lessonId: text("lesson_id").notNull(),
  page: integer("page").notNull(),
  png: text("png").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const uploads = sqliteTable("uploads", {
  id: text("id").primaryKey(),
  lessonId: text("lesson_id"),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  path: text("path").notNull(),
  extractedText: text("extracted_text").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});

export const flashcards = sqliteTable("flashcards", {
  id: text("id").primaryKey(),
  lessonId: text("lesson_id"),
  subject: text("subject").notNull().default("other"),
  front: text("front").notNull(),
  back: text("back").notNull(),
  stability: real("stability").notNull().default(0),
  difficulty: real("difficulty").notNull().default(0),
  reps: integer("reps").notNull().default(0),
  lapses: integer("lapses").notNull().default(0),
  state: text("state").notNull().default("new"),
  due: integer("due").notNull(),
  lastReview: integer("last_review"),
  createdAt: integer("created_at").notNull(),
});

export const quizAttempts = sqliteTable("quiz_attempts", {
  id: text("id").primaryKey(),
  lessonId: text("lesson_id"),
  questions: text("questions", { mode: "json" }).notNull(),
  answers: text("answers", { mode: "json" }).notNull().default([]),
  score: real("score"),
  feedback: text("feedback", { mode: "json" }).notNull().default([]),
  createdAt: integer("created_at").notNull(),
});

export const mistakes = sqliteTable("mistakes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  subject: text("subject").notNull(),
  pattern: text("pattern").notNull(),
  count: integer("count").notNull().default(1),
  lastSeen: integer("last_seen").notNull(),
});

export const studyGuides = sqliteTable("study_guides", {
  lessonId: text("lesson_id").primaryKey(),
  content: text("content", { mode: "json" }).notNull(),
  createdAt: integer("created_at").notNull(),
});

export const studyLog = sqliteTable("study_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  day: text("day").notNull(), // YYYY-MM-DD local
  minutes: real("minutes").notNull().default(0),
});
