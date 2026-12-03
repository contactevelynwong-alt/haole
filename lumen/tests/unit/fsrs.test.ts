import { describe, expect, it } from "vitest";
import { newCard, review, previewIntervals, formatInterval } from "@/shared/fsrs";

const DAY = 86_400_000;

describe("FSRS scheduler", () => {
  it("new cards are due now", () => {
    const c = newCard(1000);
    expect(c.state).toBe("new");
    expect(c.due).toBeLessThanOrEqual(1000);
  });
  it("better grades give longer intervals", () => {
    const now = Date.now();
    const c = newCard(now);
    const due = [1, 2, 3, 4].map((g) => review(c, g as 1 | 2 | 3 | 4, now).due - now);
    expect(due[0]).toBeLessThan(due[1]);
    expect(due[1]).toBeLessThanOrEqual(due[2]);
    expect(due[2]).toBeLessThan(due[3]);
  });
  it("successful reviews grow the interval; a lapse shrinks it", () => {
    let now = Date.now();
    let c = review(newCard(now), 3, now);
    const intervals: number[] = [];
    for (let i = 0; i < 4; i++) {
      now = c.due;
      const next = review(c, 3, now);
      intervals.push(next.due - now);
      c = next;
    }
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]).toBeGreaterThan(intervals[i - 1]);
    expect(intervals[intervals.length - 1]).toBeGreaterThan(5 * DAY);
    const lapsed = review(c, 1, c.due);
    expect(lapsed.lapses).toBe(c.lapses + 1);
    expect(lapsed.due - c.due).toBeLessThan(DAY);
  });
  it("previews and formats intervals", () => {
    const p = previewIntervals(newCard());
    expect(Object.keys(p)).toEqual(["1", "2", "3", "4"]);
    expect(formatInterval(10 * 60_000)).toMatch(/10\s?m/);
    expect(formatInterval(3 * DAY)).toMatch(/3\s?d/);
  });
});
