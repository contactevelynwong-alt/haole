// Incremental sentence splitter for streamed tutor text. Emits a sentence as soon as it ends,
// so text-to-speech can begin on sentence 1 while sentence 2 is still being generated.

const ABBREV = /\b(e\.g|i\.e|etc|vs|Mr|Mrs|Ms|Dr|Prof|St|approx|Fig|Eq|No)\.$/i;

export class SentenceSplitter {
  private buf = "";

  /** Feed streamed text; returns any sentences completed by it. */
  push(text: string): string[] {
    this.buf += text;
    const out: string[] = [];
    // A sentence ends at . ! ? or : followed by whitespace (we need the lookahead char to avoid splitting 3.14).
    const re = /([.!?…]+["')\]]*)(\s+)|(\n{1,})/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(this.buf))) {
      const end = m.index + (m[1]?.length ?? 0);
      const candidate = this.buf.slice(last, end).trim();
      if (m[1] && ABBREV.test(candidate)) continue;
      // Avoid splitting decimals like "3. 5" isn't a concern since we require whitespace; but avoid tiny fragments.
      if (candidate.length === 0) {
        last = re.lastIndex;
        continue;
      }
      if (candidate.length < 4 && !m[3]) continue; // "Ok." too short? keep merging into next
      out.push(candidate);
      last = re.lastIndex;
    }
    this.buf = this.buf.slice(last);
    // Very long run-on with a comma: split at the comma so speech starts sooner.
    if (this.buf.length > 220) {
      const idx = this.buf.lastIndexOf(", ", 200);
      if (idx > 60) {
        out.push(this.buf.slice(0, idx + 1).trim());
        this.buf = this.buf.slice(idx + 2);
      }
    }
    return out.map(cleanForSpeech).filter(Boolean);
  }

  /** Flush whatever is buffered (end of a text block, or before a tool call). */
  flush(): string[] {
    const t = cleanForSpeech(this.buf.trim());
    this.buf = "";
    return t ? [t] : [];
  }

  get pending() {
    return this.buf;
  }
}

/** Strip markdown and LaTeX that sometimes leaks into speech. */
export function cleanForSpeech(s: string): string {
  return s
    .replace(/\*\*|__|`+/g, "")
    .replace(/^#+\s*/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\$+([^$]*)\$+/g, "$1")
    .replace(/\\\(|\\\)|\\\[|\\\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const isSilentMarker = (s: string) => /^\s*<?\s*silent\s*>?\s*\.?\s*$/i.test(s) || /^\s*\(silent\)\s*$/i.test(s);
