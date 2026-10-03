import { describe, it, expect } from "vitest";
import { createStreamedPunctuationFilter } from "../streamedPunctuationFilter";
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";

// Live test 2026-10-02: the stream showed "pick from — let me know"; the saved reply did not.
const streamed = (text, size) => {
  const f = createStreamedPunctuationFilter();
  let out = "";
  for (let i = 0; i < text.length; i += size) out += f.feed(text.slice(i, i + size));
  return { out: out + f.flush(), f };
};

const replies = [
  "Here are three directions to pick from — let me know which ones you want.",
  "Ad 7 argues one thing — comfort — and the rest argue others.\n\nWant a new one — or keep it?",
  "Fine; we'll keep it.\n\n1. **Wool** · On the image: \"Wool.\"\n2. **Wash** · No words",
  "No dashes here at all.\n\nJust two paragraphs.",
];

describe("the streamed reply", () => {
  it("ends exactly as the saved reply does, however it is chunked", () => {
    for (const text of replies) for (const size of [1, 3, 7, 40]) expect(streamed(text, size).out).toBe(stripBannedFromText(text));
  });

  it("never shows a dash, and holds only the paragraph after one", () => {
    const f = createStreamedPunctuationFilter();
    expect(f.feed("First paragraph done.\n\nPick from — let")).toBe("First paragraph done.\n\nPick from");
    expect(f.feed(" me know.")).toBe("");
    expect(f.flush()).toBe(". Let me know.");
  });
});
