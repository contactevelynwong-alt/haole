// Shared whiteboard: the tutor's SVG drawings underneath, the student's pen strokes on top.

const W = 1200, H = 800; // canvas pixels (3:2, matches the tutor's 600x400 viewBox at 2x)

export class Whiteboard {
  constructor({ boardEl, canvas, tutorLayer, onChange }) {
    this.boardEl = boardEl;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.tutorLayer = tutorLayer;
    this.onChange = onChange || (() => {});
    this.strokes = [];
    this.current = null;
    this.tool = "pen";
    this.color = "#1E1B33";
    this.size = 4;
    this.drawings = [];      // tutor SVG markup, in order
    this.drawingIndex = -1;
    this.dirty = false;      // student drew since the last send
    this._bindPointer();
  }

  // ------------------------------------------------------------ student ink
  _pos(e) {
    const r = this.canvas.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }

  _bindPointer() {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      const p = this._pos(e);
      this.current = { tool: this.tool, color: this.color, size: this.size * 2, points: [p] };
    });
    c.addEventListener("pointermove", (e) => {
      if (!this.current) return;
      const p = this._pos(e);
      if (this.current.tool === "line") this.current.points[1] = p;
      else this.current.points.push(p);
      this.redraw();
      this._drawStroke(this.current);
    });
    const end = () => {
      if (!this.current) return;
      if (this.current.points.length === 1) this.current.points.push({ ...this.current.points[0] });
      this.strokes.push(this.current);
      this.current = null;
      this.redraw();
      this.dirty = true;
      this.onChange();
    };
    c.addEventListener("pointerup", end);
    c.addEventListener("pointercancel", end);
  }

  _drawStroke(s) {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.size;
    if (s.tool === "highlighter") { ctx.globalAlpha = 0.3; ctx.lineWidth = s.size * 4; }
    if (s.tool === "eraser") { ctx.globalCompositeOperation = "destination-out"; ctx.lineWidth = s.size * 5; }
    ctx.beginPath();
    const pts = s.points;
    ctx.moveTo(pts[0].x, pts[0].y);
    if (s.tool === "line") {
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last.x, last.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  redraw() {
    this.ctx.clearRect(0, 0, W, H);
    for (const s of this.strokes) this._drawStroke(s);
  }

  undo() { this.strokes.pop(); this.redraw(); this.onChange(); }
  clearMarks() { this.strokes = []; this.redraw(); this.dirty = false; this.onChange(); }
  blank() { this.clearMarks(); this.tutorLayer.innerHTML = ""; this.drawingIndex = -1; this._label(); }
  reset() { this.drawings = []; this.blank(); }
  get hasInk() { return this.strokes.some((s) => s.tool !== "eraser"); }

  // ------------------------------------------------------------ tutor drawings
  addDrawing(svg) {
    this.drawings.push(svg);
    this.show(this.drawings.length - 1, true);
  }

  show(i, animate = false) {
    if (i < 0 || i >= this.drawings.length) return;
    if (i !== this.drawingIndex) this.clearMarks(); // marks belong to the drawing they were made on
    this.drawingIndex = i;
    this.tutorLayer.innerHTML = this.drawings[i];
    if (animate) this._animate();
    this.boardEl.classList.remove("flash");
    void this.boardEl.offsetWidth;
    this.boardEl.classList.add("flash");
    this._label();
  }

  prev() { this.show(this.drawingIndex - 1); }
  next() { this.show(this.drawingIndex + 1); }

  _label() {
    const el = document.getElementById("drawing-label");
    if (!el) return;
    el.textContent = this.drawings.length
      ? this.drawingIndex >= 0 ? `Tutor drawing ${this.drawingIndex + 1} of ${this.drawings.length}` : "Blank board"
      : "No tutor drawings yet";
  }

  /** "Hand-draw" the SVG: each shape's stroke is revealed in order. */
  _animate() {
    const layer = this.tutorLayer;
    const shapes = layer.querySelectorAll("line, rect, circle, ellipse, polyline, polygon, path, text");
    let delay = 0;
    shapes.forEach((el) => {
      let len = 300;
      try { if (el.getTotalLength) len = Math.ceil(el.getTotalLength()) || 300; } catch { /* text */ }
      const dur = Math.min(0.9, 0.25 + len / 1500);
      el.style.setProperty("--len", len);
      el.style.setProperty("--dur", `${dur}s`);
      el.style.setProperty("--delay", `${delay}s`);
      delay += el.tagName === "text" ? 0.12 : dur * 0.6;
    });
    layer.classList.remove("animate");
    void layer.offsetWidth;
    layer.classList.add("animate");
  }

  // ------------------------------------------------------------ export
  /** Composite tutor drawing + student ink onto white, as a PNG data URL. */
  async toDataURL() {
    const out = document.createElement("canvas");
    out.width = W; out.height = H;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    const svgEl = this.tutorLayer.querySelector("svg");
    if (svgEl) {
      const clone = svgEl.cloneNode(true);
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", W);
      clone.setAttribute("height", H);
      const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: "image/svg+xml" });
      const url = URL.createObjectURL(blob);
      try {
        const img = await new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = rej;
          im.src = url;
        });
        ctx.drawImage(img, 0, 0, W, H);
      } catch { /* drawing couldn't be rasterized; send ink only */ }
      URL.revokeObjectURL(url);
    }
    ctx.drawImage(this.canvas, 0, 0);
    return out.toDataURL("image/png");
  }
}
