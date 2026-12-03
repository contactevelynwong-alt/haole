import { describe, expect, it } from "vitest";
import { BoardModel, MARGIN_X, TOP_Y } from "@/server/tutor/layout";
import { bboxIntersects, type AnyBoardObject } from "@/shared/board";

const obj = (id: string, x: number, y: number, w: number, h: number, author: "tutor" | "student" = "tutor", type: any = "text"): AnyBoardObject =>
  ({ id, page: 0, author, type, bbox: { x, y, w, h }, data: type === "ink" ? { points: [[x, y, 0.5], [x + w, y + h, 0.5]], color: "auto", size: 4 } : { text: id }, createdAt: 0 }) as any;

describe("BoardModel layout", () => {
  it("places the first object at the top-left margin and stacks the next below", () => {
    const m = new BoardModel();
    const a = m.place(300, 40);
    expect(a).toMatchObject({ x: MARGIN_X, y: TOP_Y });
    m.add(obj("t1", a.x, a.y, a.w, a.h));
    const b = m.place(200, 40);
    expect(b.y).toBeGreaterThan(a.y + a.h);
  });
  it("never overlaps existing objects", () => {
    const m = new BoardModel();
    m.add(obj("t1", 80, 80, 400, 300));
    const b = m.place(200, 60, { x: 100, y: 100 });
    expect(bboxIntersects(b, { x: 80, y: 80, w: 400, h: 300 })).toBe(false);
  });
  it("supports relative placement and keeps it inside the viewport", () => {
    const m = new BoardModel();
    m.viewport = { x: 0, y: 0, w: 900, h: 700 };
    m.add(obj("g1", 80, 80, 420, 300, "tutor", "graph"));
    const r = m.place(200, 40, { place: "right_of:g1" });
    expect(r.x).toBe(80 + 420 + 40);
    const wide = m.place(500, 40, { place: "right_of:g1" });
    expect(wide.x + wide.w).toBeLessThanOrEqual(900);
    expect(wide.y).toBeGreaterThanOrEqual(380);
  });
  it("describes the board including the student's work", () => {
    const m = new BoardModel();
    m.add(obj("t1", 80, 80, 300, 40));
    m.add(obj("s1", 100, 200, 120, 40, "student", "ink"));
    const d = m.describe();
    expect(d).toContain("t1");
    expect(d).toMatch(/STUDENT/);
    expect(m.takeNewStudentWork().count).toBeGreaterThan(0);
    expect(m.takeNewStudentWork().count).toBe(0);
  });
});
