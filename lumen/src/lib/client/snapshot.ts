"use client";
// Board snapshots for Claude (auto-glance, check my work, pointing) and thumbnails/exports.
import { toCanvas, getFontEmbedCSS } from "html-to-image";
import type { BBox, InkData } from "@/shared/board";
import { useBoard, visibleWorld } from "./board-store";
import { inkPath } from "@/components/board/ink";
import { bboxIntersects } from "@/shared/board";

export type ImagePayload = { mediaType: "image/png" | "image/jpeg"; data: string };

let fontCss: Promise<string> | null = null;
const boardEl = () => document.querySelector<HTMLElement>("[data-testid=whiteboard]");

function filter(node: HTMLElement) {
  return !(node instanceof HTMLElement && (node.dataset?.ui !== undefined || node.getAttribute?.("aria-hidden") === "true"));
}

async function capture(scale = 1): Promise<HTMLCanvasElement | null> {
  const el = boardEl();
  if (!el) return null;
  try {
    fontCss ??= getFontEmbedCSS(el).catch(() => "");
    const css = await fontCss;
    const bg = getComputedStyle(el).backgroundColor || "#ffffff";
    return await Promise.race([
      toCanvas(el, { pixelRatio: scale, backgroundColor: bg, fontEmbedCSS: css, filter: filter as any, cacheBust: false }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
  } catch (e) {
    console.warn("[lumen] snapshot failed, using simple renderer", e);
    return null;
  }
}

/** Simple fallback renderer: student ink faithfully, other objects as labelled boxes. */
function simpleRender(region: BBox, scale: number): HTMLCanvasElement {
  const s = useBoard.getState();
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(region.w * scale));
  c.height = Math.max(1, Math.round(region.h * scale));
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.setTransform(scale, 0, 0, scale, -region.x * scale, -region.y * scale);
  for (const id of s.order) {
    const o = s.objects[id];
    if (!o || o.page !== s.page || !bboxIntersects(o.bbox, region)) continue;
    if (o.type === "ink") {
      ctx.fillStyle = (o.data as InkData).color === "auto" ? "#1c1b1f" : (o.data as InkData).color;
      ctx.fill(inkPath(o.data as InkData));
    } else {
      ctx.strokeStyle = o.author === "tutor" ? "#c7c7d1" : "#1c1b1f";
      ctx.strokeRect(o.bbox.x, o.bbox.y, o.bbox.w, o.bbox.h);
      ctx.fillStyle = o.author === "tutor" ? "#8888a0" : "#1c1b1f";
      ctx.font = "16px sans-serif";
      const d = o.data as any;
      ctx.fillText(`${o.id}: ${d.text ?? d.latex ?? o.type}`.slice(0, 60), o.bbox.x + 4, o.bbox.y + 18);
    }
  }
  return c;
}

/** Capture a world-space region of the current page as a JPEG for Claude. */
export async function snapshotRegion(region: BBox, maxW = 1100): Promise<ImagePayload> {
  const s = useBoard.getState();
  const pad = 30;
  const r = { x: region.x - pad, y: region.y - pad, w: region.w + pad * 2, h: region.h + pad * 2 };
  const vis = visibleWorld(s.camera, s.viewport);
  const fullyVisible = r.x >= vis.x - 5 && r.y >= vis.y - 5 && r.x + r.w <= vis.x + vis.w + 5 && r.y + r.h <= vis.y + vis.h + 5;
  let out: HTMLCanvasElement | null = null;
  if (fullyVisible) {
    const full = await capture(Math.min(2, window.devicePixelRatio || 1));
    if (full) {
      const k = full.width / s.viewport.w;
      const sx = (r.x - s.camera.x) * s.camera.zoom * k;
      const sy = (r.y - s.camera.y) * s.camera.zoom * k;
      const sw = r.w * s.camera.zoom * k;
      const sh = r.h * s.camera.zoom * k;
      const scale = Math.min(1, maxW / sw);
      out = document.createElement("canvas");
      out.width = Math.max(1, Math.round(sw * scale));
      out.height = Math.max(1, Math.round(sh * scale));
      out.getContext("2d")!.drawImage(full, sx, sy, sw, sh, 0, 0, out.width, out.height);
    }
  }
  if (!out) out = simpleRender(r, Math.min(1.5, maxW / r.w));
  return toPayload(out, "image/jpeg");
}

/** The whole visible board (thumbnails, exports). */
export async function snapshotViewport(maxW = 1600, type: "image/png" | "image/jpeg" = "image/png"): Promise<ImagePayload | null> {
  const full = await capture(Math.min(2, window.devicePixelRatio || 1));
  if (!full) return null;
  const scale = Math.min(1, maxW / full.width);
  const c = document.createElement("canvas");
  c.width = Math.round(full.width * scale);
  c.height = Math.round(full.height * scale);
  c.getContext("2d")!.drawImage(full, 0, 0, c.width, c.height);
  return toPayload(c, type);
}

function toPayload(c: HTMLCanvasElement, type: "image/png" | "image/jpeg"): ImagePayload {
  const url = c.toDataURL(type, 0.85);
  return { mediaType: type, data: url.split(",")[1] };
}

export async function exportBoard(kind: "png" | "pdf", title = "lumen-board") {
  const st = useBoard.getState();
  const cam = st.camera;
  st.zoomToFit();
  await new Promise((r) => setTimeout(r, 650));
  const img = await snapshotViewport(2400, "image/png");
  st.setCamera(cam, true);
  if (!img) return;
  const safe = title.replace(/[^\w\- ]+/g, "").trim() || "lumen-board";
  if (kind === "png") {
    const a = document.createElement("a");
    a.href = `data:image/png;base64,${img.data}`;
    a.download = `${safe}.png`;
    a.click();
    return;
  }
  const { jsPDF } = await import("jspdf");
  const im = new Image();
  im.src = `data:image/png;base64,${img.data}`;
  await im.decode();
  const landscape = im.width > im.height;
  const pdf = new jsPDF({ orientation: landscape ? "landscape" : "portrait", unit: "pt", format: "a4" });
  const pw = pdf.internal.pageSize.getWidth(),
    ph = pdf.internal.pageSize.getHeight();
  const s = Math.min((pw - 48) / im.width, (ph - 72) / im.height);
  pdf.setFontSize(14);
  pdf.text(title, 24, 32);
  pdf.addImage(im, "PNG", (pw - im.width * s) / 2, 48, im.width * s, im.height * s);
  pdf.save(`${safe}.pdf`);
}
