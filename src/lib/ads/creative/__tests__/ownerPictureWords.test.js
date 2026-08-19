import { describe, it, expect } from "vitest";
import { resolvePictureWords, ownerTypedWords, MAX_PICTURE_WORDS } from "../ownerPictureWords";

// The real brief, 2026-08-19.
const SAID = "I want to test 3 angles. Second angle is testing - still losing money on Meta ads? "
  + "let blot anlayze your campaign for free. Third angle is testing our 3 month refund challenge.";

const resolve = (over = {}) => resolvePictureWords({ ownerSaid: SAID, ...over });

describe("resolvePictureWords", () => {
  it("sets the owner's line, not Blot's, when they wrote one", () => {
    const out = resolve({
      ownerWords: "Still losing money on Meta ads?",
      blotWords: "Stop wasting your Meta budget",
    });
    expect(out.words).toBe("Still losing money on Meta ads?");
    expect(out.source).toBe("owner");
    expect(out.problem).toBeNull();
  });

  it("leaves the line to Blot when the owner wrote none, which is the normal case", () => {
    const out = resolve({ ownerWords: null, blotWords: "Meta campaigns in 60 seconds" });
    expect(out.words).toBe("Meta campaigns in 60 seconds");
    expect(out.source).toBe("blot");
    expect(out.problem).toBeNull();
  });

  it("refuses a paraphrase dressed up as the owner's words", () => {
    const out = resolve({
      ownerWords: "Stop wasting your Meta budget",
      blotWords: "Stop wasting your Meta budget",
    });
    expect(out.problem).toBe("not_said");
    expect(out.words).toBeNull();
  });

  it("matches across punctuation and casing, so quoting style never decides it", () => {
    expect(resolve({ ownerWords: "STILL LOSING MONEY ON META ADS" }).problem).toBeNull();
    expect(resolve({ ownerWords: "still losing money on meta ads?!" }).problem).toBeNull();
  });

  describe("a line too long for the picture", () => {
    const LONG = "still losing money on Meta ads? let blot anlayze your campaign for free";

    it("is long enough to trip the limit", () => {
      expect(LONG.length).toBeGreaterThan(MAX_PICTURE_WORDS);
    });

    it("stops and asks rather than shortening it for them", () => {
      const out = resolve({ ownerWords: LONG });
      expect(out.problem).toBe("too_long");
      expect(out.words).toBeNull();
    });

    it("keeps it exactly as written once the owner says to", () => {
      const out = resolve({ ownerWords: LONG, keepsLong: true });
      expect(out.words).toBe(LONG);
      expect(out.source).toBe("owner");
      expect(out.problem).toBeNull();
      expect(out.overLength).toBe(true);
    });

    it("never silently falls back to Blot's line", () => {
      expect(resolve({ ownerWords: LONG, blotWords: "Stop wasting your Meta budget" }).words).toBeNull();
    });
  });

  it("does not flag a line that exactly fills the slot", () => {
    const said = "x".repeat(MAX_PICTURE_WORDS);
    const out = resolvePictureWords({ ownerWords: said, ownerSaid: said });
    expect(out.problem).toBeNull();
    expect(out.overLength).toBe(false);
  });

  it("treats a blank or whitespace-only owner line as none given", () => {
    expect(resolve({ ownerWords: "   ", blotWords: "Blot's line" }).source).toBe("blot");
  });
});

describe("ownerTypedWords", () => {
  // ⚠️ No 8-character floor, unlike ownerReallySaid. That floor stops a bare "ok"
  // excusing an image; here a short TRUE line is exactly what a headline wants, and
  // a floor would dead-end the shortest legitimate ones.
  it("accepts a short line the owner really typed", () => {
    expect(ownerTypedWords("run it at $59/mo", "$59/mo")).toBe(true);
    expect(ownerTypedWords("say Free trial on it", "Free trial")).toBe(true);
  });

  it("rejects words that appear nowhere", () => {
    expect(ownerTypedWords("make it about speed", "Fire your agency")).toBe(false);
  });

  it("fails open with no history and closed with no words", () => {
    expect(ownerTypedWords("", "anything at all")).toBe(true);
    expect(ownerTypedWords(SAID, "")).toBe(false);
  });
});
