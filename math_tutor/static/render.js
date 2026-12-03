// Markdown + KaTeX + whiteboard-SVG rendering for tutor messages.
/* global marked, DOMPurify, katex */

const SVG_TAGS = ["svg", "g", "line", "rect", "circle", "ellipse", "polyline", "polygon", "path", "text", "tspan"];
const SVG_ATTRS = [
  "viewbox", "xmlns", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "width", "height",
  "points", "d", "fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-dasharray",
  "opacity", "fill-opacity", "stroke-opacity", "font-size", "font-family", "font-weight", "font-style",
  "text-anchor", "dominant-baseline", "transform", "dx", "dy",
];

/** Sanitize a tutor-drawn SVG down to a small, safe set of shapes. Returns markup or "". */
export function sanitizeSvg(svgText) {
  const clean = DOMPurify.sanitize(svgText, {
    USE_PROFILES: { svg: true },
    ALLOWED_TAGS: SVG_TAGS,
    ALLOWED_ATTR: SVG_ATTRS,
  });
  if (!/^\s*<svg[\s>]/i.test(clean)) return "";
  // Make sure it scales to its container.
  return clean.replace(/^\s*<svg/i, '<svg preserveAspectRatio="xMidYMid meet"');
}

/** Split raw tutor text into whiteboard drawings and the remaining markdown. */
export function extractDrawings(raw) {
  const drawings = [];
  let text = raw.replace(/```whiteboard\s*\n([\s\S]*?)```/g, (_, svg) => {
    drawings.push(svg.trim());
    return `\n\nMWBOARD${drawings.length - 1}X\n\n`;
  });
  // An unfinished drawing at the end (still streaming).
  let pending = false;
  const open = text.indexOf("```whiteboard");
  if (open !== -1) {
    text = text.slice(0, open) + "\n\nMWPENDINGX\n\n";
    pending = true;
  }
  return { text, drawings, pending };
}

function renderTex(tex, display) {
  try {
    return katex.renderToString(tex, { displayMode: display, throwOnError: false, trust: false, strict: "ignore" });
  } catch {
    return display ? `<pre>${escapeHtml(tex)}</pre>` : `<code>${escapeHtml(tex)}</code>`;
  }
}

export function escapeHtml(s) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/**
 * Render markdown with LaTeX. Math is pulled out before markdown parsing (so
 * `_` and `*` inside formulas survive), and put back as KaTeX HTML after sanitizing.
 * Returns { html, drawings } where html contains `<div data-drawing="i">` slots.
 */
export function renderMessage(raw, { streaming = false } = {}) {
  const { text, drawings, pending } = extractDrawings(raw);
  const math = [];
  const stash = (html) => `MWMATH${math.push(html) - 1}X`;

  let t = text.replace(/\\\$/g, () => stash("$"));
  t = t.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex) => stash(renderTex(tex, true)));
  t = t.replace(/\\\[([\s\S]+?)\\\]/g, (_, tex) => stash(renderTex(tex, true)));
  t = t.replace(/\\\(([\s\S]+?)\\\)/g, (_, tex) => stash(renderTex(tex, false)));
  t = t.replace(/\$([^\s$](?:[^$\n]*?[^\s$])?)\$/g, (_, tex) => stash(renderTex(tex, false)));
  if (streaming) {
    // Hide a half-written formula instead of flashing raw LaTeX.
    t = t.replace(/\$\$[^$]*$/, "").replace(/\$[^$\n]*$/, "");
  }

  let html = DOMPurify.sanitize(marked.parse(t, { breaks: true, gfm: true }));
  html = html.replace(/MWMATH(\d+)X/g, (_, i) => math[+i]);
  html = html.replace(/(?:<p>)?MWBOARD(\d+)X(?:<\/p>)?/g, (_, i) => `<div class="wb-slot" data-drawing="${i}"></div>`);
  html = html.replace(/(?:<p>)?MWPENDINGX(?:<\/p>)?/g, '<div class="wb-pending">✏️ Drawing on the whiteboard…</div>');
  return { html, drawings, pending };
}

/** Render a short markdown+math snippet (practice problems, feedback). */
export function renderSnippet(raw) {
  return renderMessage(raw).html;
}
