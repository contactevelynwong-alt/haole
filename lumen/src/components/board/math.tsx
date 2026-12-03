"use client";
import katex from "katex";
import { memo } from "react";

const cache = new Map<string, string>();
export function latexToHtml(latex: string, display = false) {
  const key = (display ? "D:" : "I:") + latex;
  let html = cache.get(key);
  if (!html) {
    try {
      html = katex.renderToString(latex, { throwOnError: false, displayMode: display, output: "html", strict: false, trust: false });
    } catch {
      html = latex;
    }
    if (cache.size > 800) cache.clear();
    cache.set(key, html);
  }
  return html;
}

/** Renders text with inline $math$ segments. */
export const Mixed = memo(function Mixed({ text, className }: { text: string; className?: string }) {
  const parts = String(text ?? "").split(/(\$\$[^$]+\$\$|\$[^$]+\$)/g);
  return (
    <span className={className}>
      {parts.map((p, i) => {
        if (p.startsWith("$$") && p.endsWith("$$")) return <span key={i} dangerouslySetInnerHTML={{ __html: latexToHtml(p.slice(2, -2), true) }} />;
        if (p.startsWith("$") && p.endsWith("$") && p.length > 1) return <span key={i} dangerouslySetInnerHTML={{ __html: latexToHtml(p.slice(1, -1)) }} />;
        return <span key={i}>{p}</span>;
      })}
    </span>
  );
});

export function MathView({ latex, className }: { latex: string; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: latexToHtml(latex) }} />;
}
