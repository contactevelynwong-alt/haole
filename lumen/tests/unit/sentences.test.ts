import { describe, expect, it } from "vitest";
import { SentenceSplitter, cleanForSpeech, isSilentMarker } from "@/shared/sentences";

const feed = (chunks: string[]) => {
  const s = new SentenceSplitter();
  const out: string[] = [];
  for (const c of chunks) out.push(...s.push(c));
  out.push(...s.flush());
  return out;
};

describe("SentenceSplitter", () => {
  it("emits a sentence as soon as the next one starts streaming", () => {
    const s = new SentenceSplitter();
    expect(s.push("Let's find the deriv")).toEqual([]);
    expect(s.push("ative of x squared. Fir")).toEqual(["Let's find the derivative of x squared."]);
    expect(s.flush()).toEqual(["Fir"]);
  });
  it("splits on ! ? and newlines", () => {
    expect(feed(["Great job! Ready? ", "Now look here\nand here."])).toEqual(["Great job!", "Ready?", "Now look here", "and here."]);
  });
  it("does not split decimals or common abbreviations", () => {
    expect(feed(["Pi is about 3.14 here. ", "Use a tool, e.g. a ruler. Done."])).toEqual(["Pi is about 3.14 here.", "Use a tool, e.g. a ruler.", "Done."]);
  });
  it("breaks long run-ons at a comma so speech starts early", () => {
    const long = "When we zoom in really close on the curve " + "and keep zooming in further and further, ".repeat(5);
    const out = new SentenceSplitter().push(long);
    expect(out.length).toBe(1);
    expect(out[0].endsWith(",")).toBe(true);
  });
});

describe("cleanForSpeech", () => {
  it("strips markdown and math delimiters", () => {
    expect(cleanForSpeech("**Look** at $x^2$ — `code`")).toBe("Look at x^2 — code");
    expect(cleanForSpeech("- a bullet")).toBe("a bullet");
  });
});

describe("isSilentMarker", () => {
  it("recognises silent replies", () => {
    for (const s of ["<silent>", " <silent> ", "silent", "(silent)"]) expect(isSilentMarker(s)).toBe(true);
    expect(isSilentMarker("That looks right, keep going.")).toBe(false);
  });
});
