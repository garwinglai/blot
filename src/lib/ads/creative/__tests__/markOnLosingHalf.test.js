import { describe, it, expect } from "vitest";
import {
  isSplitRegister, markSideInScene, markOnLosingHalf, moveMarkToProductHalf,
} from "../markOnLosingHalf";

/**
 * ⚠️ The advertiser's name and mark must land on the product's half, not the old
 * way's half. Prose alone does not hold this, so it is a gate.
 *
 * Keep the button clause in this fixture: a narrow character window around
 * "logo" can reach back over the full stop into the button's "sits low-right"
 * and misread the mark's position, and a trimmed fixture without that clause
 * would not catch it.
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

  // ⚠️ The headline also says "upper-left". Reading that as the mark's position would
  // rewrite a scene whose mark is already correct.
  it("does not read the headline's position as the mark's", () => {
    const ok = 'Headline floating in the upper-left third over the left panel. '
      + 'Blot logo small in the bottom-right corner.';
    expect(markSideInScene(ok)).toBe("right");
  });

  it("reads the position stated before the mark, too", () => {
    expect(markSideInScene("Bottom-left corner: the Blot wordmark, small.")).toBe("left");
  });

  // ⚠️ A character window around "logo" must not cross the full stop and read the
  // button's side as the mark's.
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
   * ⚠️ The panels must not move with it. A blanket left→right would swap which half is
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
