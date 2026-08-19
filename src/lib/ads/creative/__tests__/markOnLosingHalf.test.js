import { describe, it, expect } from "vitest";
import {
  isSplitRegister, markSideInScene, markOnLosingHalf, moveMarkToProductHalf,
} from "../markOnLosingHalf";

/**
 * ⚠️ THE AD SAID BLOT IS THE OLD WAY, TWICE. The register has said "the advertiser's
 * name and mark belong to the product's half alone" since 2026-08-17, and on
 * 2026-08-19 the scene still ended "Blot logo small in the bottom-left corner" with
 * the left half headed "By hand". The render obeyed. Prose has lost this fight twice,
 * so it is a gate now.
 */
/**
 * ⚠️ THE SCENE THAT SHIPPED, VERBATIM, and shortening it once already cost a false pass.
 * The first detector used a 60-character window around "logo", which reaches back over
 * the full stop into the BUTTON's "sits low-right" and reported the mark as correctly
 * placed. The fixture at the time had been trimmed and did not contain that clause, so
 * the test went green on a detector that could not catch the bug it was written for.
 * Keep the button clause. It is the whole trap.
 */
const LIVE = 'A clean split-composition square ad on near-white (#FAFAFA) ground. '
  + 'LEFT HALF — headed "By hand" in small muted-violet (#BBA8CF) type — shows a '
  + 'fragmented tangle of sticky notes, a half-filled spreadsheet row, and a rough '
  + 'pencil checklist on a pale warm surface, rendered as a flat graphic, slightly '
  + 'chaotic. RIGHT HALF — headed "With Blot" in deep violet (#795DA5) — shows a single '
  + 'crisp campaign card in the product\'s own chrome: a status pill reading "Active", a '
  + 'row labelled "Audience targeting", a progress bar filled in deep violet, and a short '
  + 'line reading "Optimising". Hard vertical edge divides the halves. Headline "Still '
  + 'building Meta ads by hand?" set in three staggered highlight blocks — each line on '
  + 'its own deep-violet (#795DA5) plate, white (#FAFAFA) type, blocks sized to their '
  + 'line — floating in the upper-left third over the left panel. A solid muted-violet '
  + 'rounded pill button reading "See how it works" sits low-right. Blot logo small in '
  + 'the bottom-left corner.';

describe("isSplitRegister", () => {
  it("knows the split shots on both menus", () => {
    expect(isSplitRegister("before / after workflow")).toBe(true);
    expect(isSplitRegister("before / after")).toBe(true);
  });

  it("leaves every other shot alone, because they have one field", () => {
    for (const r of ["one card, close up", "conversation", "the output", "the stand-in object"]) {
      expect(isSplitRegister(r), r).toBe(false);
    }
    expect(isSplitRegister(null)).toBe(false);
  });
});

describe("markSideInScene", () => {
  it("catches the live scene that shipped the mark on the old way's half", () => {
    expect(markSideInScene(LIVE)).toBe("left");
  });

  // ⚠️ THE HEADLINE ALSO SAYS "upper-left". Reading that as the mark's position would
  // rewrite a scene whose mark is already correct.
  it("does not read the headline's position as the mark's", () => {
    const ok = 'Headline floating in the upper-left third over the left panel. '
      + 'Blot logo small in the bottom-right corner.';
    expect(markSideInScene(ok)).toBe("right");
  });

  it("reads the position stated before the mark, too", () => {
    expect(markSideInScene("Bottom-left corner: the Blot wordmark, small.")).toBe("left");
  });

  // ⚠️ THE FALSE PASS THAT SHIPPED. A character window around "logo" crosses the full
  // stop and reads the button's side as the mark's.
  it("does not read the button's position as the mark's", () => {
    expect(markSideInScene(
      'A pill button reading "See how it works" sits low-right. Blot logo bottom-left.',
    )).toBe("left");
  });

  it("says nothing when the scene never places a mark", () => {
    expect(markSideInScene("A flat violet field with a headline centred.")).toBeNull();
    expect(markSideInScene("")).toBeNull();
    expect(markSideInScene(null)).toBeNull();
  });

  it("takes a stated right placement even when the words 'not left' follow", () => {
    expect(markSideInScene("The logo sits right of the divider, never left.")).toBe("right");
  });
});

describe("markOnLosingHalf", () => {
  it("fires only for a split shot with the mark on the left", () => {
    expect(markOnLosingHalf(LIVE, "before / after workflow")).toBe(true);
  });

  // A bottom-left mark on a single-field shot is a normal, good composition.
  it("leaves a one-field shot's bottom-left mark alone", () => {
    expect(markOnLosingHalf(LIVE, "big type on brand colour")).toBe(false);
    expect(markOnLosingHalf(LIVE, "conversation")).toBe(false);
  });

  it("passes a split shot whose mark is already on the product's half", () => {
    expect(markOnLosingHalf(
      LIVE.replace("bottom-left", "bottom-right"), "before / after workflow",
    )).toBe(false);
  });
});

describe("moveMarkToProductHalf", () => {
  it("moves the mark across", () => {
    const fixed = moveMarkToProductHalf(LIVE);
    expect(fixed).toContain("Blot logo small in the bottom-right corner.");
    expect(markSideInScene(fixed)).toBe("right");
  });

  /**
   * ⚠️ THE PANELS MUST NOT MOVE WITH IT. A blanket left→right would swap which half is
   * the old way and which is the product, turning a correct ad inside out to fix a logo.
   */
  it("does not touch the panels or the headline", () => {
    const fixed = moveMarkToProductHalf(LIVE);
    expect(fixed).toContain('LEFT HALF — headed "By hand"');
    expect(fixed).toContain('RIGHT HALF — headed "With Blot"');
    expect(fixed).toContain("upper-left third over the left panel");
  });

  it("is a no-op on a scene whose mark is already right", () => {
    const ok = LIVE.replace("bottom-left", "bottom-right");
    expect(moveMarkToProductHalf(ok)).toBe(ok);
  });

  it("survives empty input", () => {
    expect(moveMarkToProductHalf("")).toBe("");
    expect(moveMarkToProductHalf(null)).toBe("");
  });
});
