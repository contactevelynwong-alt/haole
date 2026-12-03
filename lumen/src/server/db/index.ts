import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

export const DATA_DIR = path.resolve(process.env.LUMEN_DATA_DIR ?? path.join(process.cwd(), "data"));
export const UPLOAD_DIR = path.join(DATA_DIR, "uploads");

const DDL = `
CREATE TABLE IF NOT EXISTS profile (id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT '', grade TEXT NOT NULL DEFAULT 'High school', style TEXT NOT NULL DEFAULT 'stepwise', settings TEXT NOT NULL DEFAULT '{}', learner_notes TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS lessons (id TEXT PRIMARY KEY, title TEXT NOT NULL, subject TEXT NOT NULL DEFAULT 'other', topic TEXT NOT NULL DEFAULT '', plan TEXT NOT NULL DEFAULT '[]', options TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'planned', current_step INTEGER NOT NULL DEFAULT 0, completed_steps TEXT NOT NULL DEFAULT '[]', sdk_session_id TEXT, thumbnail TEXT, pages INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, minutes REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, spoken INTEGER NOT NULL DEFAULT 0, interrupted INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS messages_lesson ON messages(lesson_id);
CREATE TABLE IF NOT EXISTS board_objects (id TEXT NOT NULL, lesson_id TEXT NOT NULL, page INTEGER NOT NULL DEFAULT 0, author TEXT NOT NULL, type TEXT NOT NULL, bbox TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL, deleted_at INTEGER, duration INTEGER, PRIMARY KEY (lesson_id, id));
CREATE TABLE IF NOT EXISTS board_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, lesson_id TEXT NOT NULL, page INTEGER NOT NULL, png TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, lesson_id TEXT, filename TEXT NOT NULL, mime TEXT NOT NULL, path TEXT NOT NULL, extracted_text TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS flashcards (id TEXT PRIMARY KEY, lesson_id TEXT, subject TEXT NOT NULL DEFAULT 'other', front TEXT NOT NULL, back TEXT NOT NULL, stability REAL NOT NULL DEFAULT 0, difficulty REAL NOT NULL DEFAULT 0, reps INTEGER NOT NULL DEFAULT 0, lapses INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'new', due INTEGER NOT NULL, last_review INTEGER, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS quiz_attempts (id TEXT PRIMARY KEY, lesson_id TEXT, questions TEXT NOT NULL, answers TEXT NOT NULL DEFAULT '[]', score REAL, feedback TEXT NOT NULL DEFAULT '[]', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS mistakes (id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, pattern TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 1, last_seen INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS study_guides (lesson_id TEXT PRIMARY KEY, content TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS study_log (id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT NOT NULL UNIQUE, minutes REAL NOT NULL DEFAULT 0);
INSERT OR IGNORE INTO profile (id) VALUES (1);
`;

type DB = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

const g = globalThis as unknown as { __lumenDb?: DB };

export function getDb(): DB {
  if (g.__lumenDb) return g.__lumenDb;
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const sqlite = new Database(path.join(DATA_DIR, "lumen.db"));
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("busy_timeout = 3000");
  sqlite.exec(DDL);
  g.__lumenDb = drizzle(sqlite, { schema }) as DB;
  return g.__lumenDb;
}

export { schema };
