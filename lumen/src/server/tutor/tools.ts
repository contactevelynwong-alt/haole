// The tutor's whiteboard and study tools, exposed to Claude as an in-process MCP server.
import { createSdkMcpServer, tool } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import type { BBox, BoardObjectType } from "@/shared/board";

export interface TutorHost {
  addObject(type: BoardObjectType, data: any, placement: Placement): { id: string; bbox: BBox; page: number };
  updateObject(id: string, patch: { data?: any; bbox?: Partial<BBox>; tool?: string }): { id: string; bbox: BBox } | null;
  release(tool: string): void;
  erase(ids: string[]): string[];
  newPage(title?: string): number;
  focus(bbox: BBox): void;
  pointTo(targetId: string | undefined, at: [number, number] | undefined): { ok: boolean; error?: string };
  getBBox(id: string): BBox | null;
  yourTurn(prompt: string, area?: BBox): BBox;
  markStep(index: number): string;
  logMistake(pattern: string): void;
  rememberWhatWorks(note: string): void;
  makeFlashcard(front: string, back: string): void;
  defineTerm(term: string, definition: string): void;
  nextRowY(): number;
}

export interface Placement {
  x?: number;
  y?: number;
  place?: string;
  withSpeech?: boolean;
  width?: number;
  height?: number;
  tool?: string;
}

const color = z.string().optional().describe("CSS color. Omit for the default tutor ink. Use sparingly: e.g. '#E5484D' for emphasis, '#30A46C' for correct.");
const pos = {
  x: z.number().optional().describe("World x of the top-left corner. Omit to auto-place on the next free row."),
  y: z.number().optional().describe("World y of the top-left corner. Omit to auto-place on the next free row."),
  place: z.string().optional().describe("Relative placement, e.g. 'right_of:t3' or 'below:t5'. Overrides auto-placement."),
  with_speech: z.boolean().optional().describe("Draw during the sentence just before this call instead of after it."),
};

function ok(res: Record<string, unknown>, host: TutorHost) {
  return { content: [{ type: "text" as const, text: JSON.stringify({ ...res, next_free_row_y: host.nextRowY() }) }] };
}
function fail(msg: string) {
  return { content: [{ type: "text" as const, text: `Error: ${msg}` }], isError: true };
}
const placement = (a: any): Placement => ({ x: a.x, y: a.y, place: a.place, withSpeech: a.with_speech });

export function createTutorMcpServer(host: TutorHost) {
  const add = (tool: string, type: BoardObjectType, data: any, a: any, extra: Partial<Placement> = {}) => {
    try {
      return ok(host.addObject(type, data, { ...placement(a), ...extra, tool }), host);
    } catch (e: any) {
      host.release(tool);
      return fail(e?.message ?? String(e));
    }
  };
  const failR = (tool: string, msg: string) => {
    host.release(tool);
    return fail(msg);
  };

  const tools = [
    tool(
      "write_text",
      "Write handwriting-style text on the board, revealed stroke by stroke. Use for words, labels, short definitions, titles.",
      { text: z.string(), size: z.number().optional().describe("Font size in px. Title 40, normal 30, small label 22."), color, font: z.enum(["hand", "sans"]).optional(), ...pos },
      async (a) => add("write_text", "text", { text: a.text, size: a.size ?? 30, color: a.color, font: a.font ?? "hand" }, a),
    ),
    tool(
      "write_math",
      "Write a math expression (LaTeX, KaTeX-compatible) on the board, revealed left to right as if handwritten.",
      { latex: z.string().describe("LaTeX without surrounding $ signs, e.g. \\frac{d}{dx} x^2 = 2x"), size: z.number().optional().describe("Font size in px, default 30."), color, ...pos },
      async (a) => add("write_math", "math", { latex: a.latex, size: a.size ?? 30, color: a.color }, a),
    ),
    tool(
      "write_steps",
      "Write a step-by-step worked solution: each step is its own block (LaTeX and/or short text) with an optional one-line 'why'. The student can tap a step for 'Why this step?'.",
      {
        steps: z.array(z.object({ latex: z.string().optional(), text: z.string().optional(), why: z.string().optional().describe("Why this step, one short sentence.") })).min(1),
        ...pos,
      },
      async (a) => add("write_steps", "steps", { steps: a.steps }, a),
    ),
    tool(
      "draw_shape",
      "Draw a shape with a stroke animation. line/arrow/curved_arrow/brace use from/to. rect/ellipse/circle/triangle use x,y,width,height (or auto-place). polygon uses points.",
      {
        shape: z.enum(["line", "arrow", "curved_arrow", "rect", "circle", "ellipse", "triangle", "polygon", "brace"]),
        from: z.tuple([z.number(), z.number()]).optional(),
        to: z.tuple([z.number(), z.number()]).optional(),
        points: z.array(z.tuple([z.number(), z.number()])).optional(),
        width: z.number().optional(),
        height: z.number().optional(),
        label: z.string().optional(),
        color,
        fill: z.string().optional(),
        rough: z.boolean().optional().describe("Hand-drawn look (default true)."),
        ...pos,
      },
      async (a) => {
        let data: any = { shape: a.shape, label: a.label, color: a.color, fill: a.fill, rough: a.rough ?? true };
        if (["line", "arrow", "curved_arrow", "brace"].includes(a.shape)) {
          if (!a.from || !a.to) return failR("draw_shape", "from and to are required for " + a.shape);
          const x = Math.min(a.from[0], a.to[0]);
          const y = Math.min(a.from[1], a.to[1]);
          data = { ...data, from: a.from, to: a.to };
          return add("draw_shape", "shape", data, { ...a, x, y }, { width: Math.max(4, Math.abs(a.to[0] - a.from[0])), height: Math.max(4, Math.abs(a.to[1] - a.from[1])) });
        }
        if (a.shape === "polygon") {
          if (!a.points?.length) return failR("draw_shape", "points required for polygon");
          const xs = a.points.map((p) => p[0]);
          const ys = a.points.map((p) => p[1]);
          const x = Math.min(...xs);
          const y = Math.min(...ys);
          data.points = a.points;
          return add("draw_shape", "shape", data, { ...a, x, y }, { width: Math.max(...xs) - x, height: Math.max(...ys) - y });
        }
        return add("draw_shape", "shape", data, a, { width: a.width ?? (a.shape === "circle" ? 160 : 220), height: a.height ?? (a.shape === "circle" ? a.width ?? 160 : 140) });
      },
    ),
    tool(
      "draw_freehand",
      "Sketch custom drawings (cells, vectors, circuits, curves) as polylines. Points are relative to the sketch's top-left corner; the sketch is placed like other objects.",
      {
        paths: z.array(z.array(z.tuple([z.number(), z.number()]))).min(1),
        color,
        width: z.number().optional().describe("Stroke width, default 3."),
        closed: z.boolean().optional(),
        label: z.string().optional(),
        ...pos,
      },
      async (a) => {
        const all = a.paths.flat();
        const w = Math.max(10, ...all.map((p) => p[0]));
        const h = Math.max(10, ...all.map((p) => p[1]));
        return add("draw_freehand", "freehand", { paths: a.paths, color: a.color, width: a.width ?? 3, closed: a.closed, label: a.label }, a, { width: w, height: h + (a.label ? 30 : 0) });
      },
    ),
    tool(
      "plot_graph",
      "Plot functions on axes. Expressions use x, e.g. 'x^2', 'sin(x)', '2*x+1'. Supports points, shaded areas between curves, vertical/horizontal asymptotes, tangent lines, and animating a parameter 'a' in the expressions.",
      {
        functions: z.array(z.object({ expr: z.string(), color: z.string().optional(), label: z.string().optional(), dashed: z.boolean().optional() })).min(1),
        x_range: z.tuple([z.number(), z.number()]).optional(),
        y_range: z.tuple([z.number(), z.number()]).optional(),
        points: z.array(z.object({ x: z.number(), y: z.number(), label: z.string().optional(), color: z.string().optional() })).optional(),
        shade: z.array(z.object({ expr: z.string(), from: z.number(), to: z.number(), lower: z.string().optional(), color: z.string().optional() })).optional(),
        asymptotes: z.array(z.object({ x: z.number().optional(), y: z.number().optional() })).optional(),
        tangents: z.array(z.object({ expr: z.string(), at: z.number(), color: z.string().optional() })).optional(),
        x_label: z.string().optional(),
        y_label: z.string().optional(),
        animate: z.object({ param: z.string(), from: z.number(), to: z.number(), seconds: z.number().optional() }).optional(),
        width: z.number().optional(),
        height: z.number().optional(),
        ...pos,
      },
      async (a) =>
        add(
          "plot_graph",
          "graph",
          {
            functions: a.functions,
            xRange: a.x_range ?? [-5, 5],
            yRange: a.y_range ?? [-5, 5],
            points: a.points,
            shade: a.shade,
            asymptotes: a.asymptotes,
            tangents: a.tangents,
            xLabel: a.x_label,
            yLabel: a.y_label,
            animate: a.animate,
          },
          a,
          { width: a.width ?? 420, height: a.height ?? 300 },
        ),
    ),
    tool(
      "draw_number_line",
      "Draw a number line with points (open or closed) and intervals.",
      {
        min: z.number(),
        max: z.number(),
        step: z.number().optional(),
        points: z.array(z.object({ value: z.number(), label: z.string().optional(), open: z.boolean().optional(), color: z.string().optional() })).optional(),
        intervals: z.array(z.object({ from: z.number(), to: z.number(), color: z.string().optional(), openFrom: z.boolean().optional(), openTo: z.boolean().optional() })).optional(),
        width: z.number().optional(),
        ...pos,
      },
      async (a) => add("draw_number_line", "numberline", { min: a.min, max: a.max, step: a.step, points: a.points, intervals: a.intervals }, a, { width: a.width ?? 520, height: 80 }),
    ),
    tool(
      "draw_table",
      "Draw a table. Cells may contain LaTeX wrapped in $...$.",
      { headers: z.array(z.string()).optional(), rows: z.array(z.array(z.string())), highlight: z.array(z.tuple([z.number(), z.number()])).optional().describe("[row, col] cells to highlight"), ...pos },
      async (a) => add("draw_table", "table", { headers: a.headers, rows: a.rows, highlight: a.highlight }, a),
    ),
    tool(
      "draw_venn",
      "Draw a 2- or 3-set Venn diagram with items.",
      { sets: z.array(z.object({ label: z.string(), items: z.array(z.string()).optional() })).min(2).max(3), intersection: z.array(z.string()).optional(), title: z.string().optional(), ...pos },
      async (a) => add("draw_venn", "venn", { sets: a.sets, intersection: a.intersection, title: a.title }, a),
    ),
    tool(
      "draw_tree",
      "Draw a tree diagram (probability trees, hierarchies, factor trees, classification).",
      { root: z.any().describe("{ label: string, children?: [same shape] }"), ...pos },
      async (a) => add("draw_tree", "tree", { root: a.root }, a),
    ),
    tool(
      "draw_flowchart",
      "Draw a flowchart of nodes and edges.",
      {
        nodes: z.array(z.object({ id: z.string(), label: z.string(), kind: z.enum(["start", "process", "decision", "end"]).optional() })),
        edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional() })),
        direction: z.enum(["down", "right"]).optional(),
        ...pos,
      },
      async (a) => add("draw_flowchart", "flowchart", { nodes: a.nodes, edges: a.edges, direction: a.direction ?? "down" }, a),
    ),
    tool(
      "draw_timeline",
      "Draw a horizontal timeline of events.",
      { events: z.array(z.object({ when: z.string(), label: z.string() })).min(1), ...pos },
      async (a) => add("draw_timeline", "timeline", { events: a.events }, a),
    ),
    tool(
      "draw_molecule",
      "Draw a chemical structure from a SMILES string.",
      { smiles: z.string(), name: z.string().optional(), ...pos },
      async (a) => add("draw_molecule", "molecule", { smiles: a.smiles, name: a.name }, a),
    ),
    tool(
      "draw_code",
      "Show a syntax-highlighted code block.",
      { code: z.string(), language: z.string().describe("e.g. python, javascript, java, c"), title: z.string().optional(), ...pos },
      async (a) => add("draw_code", "code", { code: a.code, language: a.language, title: a.title }, a),
    ),
    ...(["highlight", "circle_item", "underline"] as const).map((name) =>
      tool(
        name,
        name === "highlight"
          ? "Draw attention to an existing object (yours or the student's) with a soft glowing highlight."
          : name === "circle_item"
            ? "Circle an existing object (yours or the student's) with a hand-drawn loop."
            : "Underline an existing object (yours or the student's).",
        { target_id: z.string().optional(), region: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional().describe("Use instead of target_id for part of an object."), color, with_speech: z.boolean().optional() },
        async (a) => {
          const box = a.region ?? (a.target_id ? host.getBBox(a.target_id) : null);
          if (!box) return failR(name, "Unknown target_id; give target_id of an existing object or a region.");
          const mark = name === "highlight" ? "highlight" : name === "circle_item" ? "circle" : "underline";
          const pad = mark === "underline" ? 0 : 10;
          return add(name, "mark", { mark, targetId: a.target_id, color: a.color }, { x: box.x - pad, y: box.y - pad, with_speech: a.with_speech ?? true }, { width: box.w + pad * 2, height: mark === "underline" ? box.h + 10 : box.h + pad * 2 });
        },
      ),
    ),
    tool(
      "point_to",
      "Move your pointer to an object or coordinate so the student knows what you are talking about.",
      { target_id: z.string().optional(), at: z.tuple([z.number(), z.number()]).optional() },
      async (a) => {
        const r = host.pointTo(a.target_id, a.at);
        return r.ok ? ok({ ok: true }, host) : failR("point_to", r.error ?? "bad target");
      },
    ),
    tool(
      "annotate_student_work",
      "Annotate the student's work: a green check, a red cross, a red 'look here' circle, or a short margin note next to it.",
      { target_id: z.string().optional().describe("Id of a student stroke/object (or any object)."), region: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional(), mark: z.enum(["check", "cross", "look_here", "note"]), note: z.string().optional() },
      async (a) => {
        const box = a.region ?? (a.target_id ? host.getBBox(a.target_id) : null);
        if (!box) return failR("annotate_student_work", "Give the target_id of a student object or a region.");
        if (a.mark === "look_here") return add("annotate_student_work", "mark", { mark: "look_here", targetId: a.target_id, note: a.note }, { x: box.x - 14, y: box.y - 14, with_speech: true }, { width: box.w + 28, height: box.h + 28 });
        if (a.mark === "note") return add("annotate_student_work", "mark", { mark: "note", note: a.note ?? "", targetId: a.target_id }, { x: box.x + box.w + 24, y: box.y, with_speech: true }, { width: Math.max(80, (a.note?.length ?? 6) * 11), height: 34 });
        return add("annotate_student_work", "mark", { mark: a.mark, targetId: a.target_id, note: a.note }, { x: box.x + box.w + 16, y: box.y + box.h / 2 - 20, with_speech: true }, { width: 40, height: 40 });
      },
    ),
    tool("erase", "Erase board objects by id.", { ids: z.array(z.string()).min(1) }, async (a) => ok({ erased: host.erase(a.ids) }, host)),
    tool(
      "move",
      "Move an object to a new top-left position.",
      { id: z.string(), x: z.number(), y: z.number() },
      async (a) => {
        const r = host.updateObject(a.id, { bbox: { x: a.x, y: a.y }, tool: "move" });
        return r ? ok(r, host) : failR("move", "unknown id");
      },
    ),
    tool(
      "update",
      "Change the content of an existing text, math, or sticky object (e.g. fix a typo or fill in a blank).",
      { id: z.string(), text: z.string().optional(), latex: z.string().optional(), color },
      async (a) => {
        const patch: any = {};
        if (a.text !== undefined) patch.text = a.text;
        if (a.latex !== undefined) patch.latex = a.latex;
        if (a.color !== undefined) patch.color = a.color;
        const r = host.updateObject(a.id, { data: patch, tool: "update" });
        return r ? ok(r, host) : failR("update", "unknown id");
      },
    ),
    tool("new_page", "Start a fresh board page (for a new step or when the page is full). Returns the new page index.", { title: z.string().optional().describe("Optional title written at the top.") }, async (a) => ok({ page: host.newPage(a.title) }, host)),
    tool(
      "focus_area",
      "Smoothly pan/zoom the student's camera to a region before drawing there.",
      { x: z.number(), y: z.number(), w: z.number(), h: z.number() },
      async (a) => {
        host.focus({ x: a.x, y: a.y, w: a.w, h: a.h });
        return ok({ ok: true }, host);
      },
    ),
    tool(
      "your_turn",
      "Hand the pen to the student. Shows a 'Your turn' chip with the prompt. After calling this, stop talking and wait.",
      { prompt: z.string().describe("What the student should try, e.g. 'Find the derivative of 3x squared'."), area: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() }).optional().describe("Where they should work. Default: below the current content.") },
      async (a) => ok({ work_area: host.yourTurn(a.prompt, a.area) }, host),
    ),
    tool("add_step_marker", "Mark a lesson-plan step as complete (0-based index) and move to the next.", { step: z.number().int() }, async (a) => ok({ status: host.markStep(a.step) }, host)),
    tool("log_mistake", "Record a reusable mistake pattern the student made (for later practice).", { pattern: z.string().describe("Short pattern, e.g. 'sign error when distributing a negative'") }, async (a) => {
      host.logMistake(a.pattern);
      return ok({ ok: true }, host);
    }),
    tool("remember_what_works", "Remember an explanation style that worked well for this student.", { note: z.string() }, async (a) => {
      host.rememberWhatWorks(a.note);
      return ok({ ok: true }, host);
    }),
    tool("make_flashcard", "Save a flashcard for spaced review. Front/back may contain LaTeX in $...$.", { front: z.string(), back: z.string() }, async (a) => {
      host.makeFlashcard(a.front, a.back);
      return ok({ ok: true }, host);
    }),
    tool("define_term", "Give a short definition for a key term you just used, shown as a tappable glossary popover in the transcript.", { term: z.string(), definition: z.string() }, async (a) => {
      host.defineTerm(a.term, a.definition);
      return ok({ ok: true }, host);
    }),
  ];

  return { server: createSdkMcpServer({ name: "board", version: "1.0.0", tools, alwaysLoad: true }), names: tools.map((t: any) => `mcp__board__${t.name}`) };
}
