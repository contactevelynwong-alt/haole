// Upload handling: store files under ./data/uploads and extract text from PDFs and .docx.
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { getDb, schema, UPLOAD_DIR } from "./db";

export async function extractText(filePath: string, mime: string, filename: string): Promise<string> {
  try {
    if (mime === "application/pdf" || filename.toLowerCase().endsWith(".pdf")) {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const data = new Uint8Array(fs.readFileSync(filePath));
      const doc = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false } as any).promise;
      const pages: string[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, 80); i++) {
        const page = await doc.getPage(i);
        const tc = await page.getTextContent();
        pages.push(`--- page ${i} ---\n` + tc.items.map((it: any) => ("str" in it ? it.str : "")).join(" ").replace(/\s+/g, " "));
      }
      return pages.join("\n");
    }
    if (filename.toLowerCase().endsWith(".docx") || mime.includes("wordprocessingml")) {
      const mammoth = await import("mammoth");
      const r = await mammoth.extractRawText({ path: filePath });
      return r.value;
    }
    if (mime.startsWith("text/") || /\.(md|txt|csv)$/i.test(filename)) return fs.readFileSync(filePath, "utf8");
  } catch (e) {
    console.warn("[lumen] text extraction failed for", filename, e);
  }
  return "";
}

export async function saveUpload(file: File, lessonId: string | null) {
  const id = nanoid(12);
  const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "file";
  const dest = path.join(UPLOAD_DIR, `${id}-${safe}`);
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await file.arrayBuffer()));
  let mime = file.type || "application/octet-stream";
  if (mime === "image/jpg") mime = "image/jpeg";
  const text = mime.startsWith("image/") ? "" : await extractText(dest, mime, file.name);
  getDb().insert(schema.uploads).values({ id, lessonId, filename: file.name, mime, path: dest, extractedText: text, createdAt: Date.now() }).run();
  return { id, filename: file.name, mime, chars: text.length };
}

export function uploadsFor(ids: string[]) {
  const db = getDb();
  return ids.map((id) => db.select().from(schema.uploads).all().find((u) => u.id === id)).filter(Boolean) as (typeof schema.uploads.$inferSelect)[];
}
