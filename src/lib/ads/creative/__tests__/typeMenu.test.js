/**
 * How the words are set is its own decision, and until 2026-09-09 nothing ever asked it.
 *
 * ⚠️ THE OLD MENU WAS A LIST OF CONTAINERS. Eleven of OVERLAY_TREATMENTS' sixteen
 * entries name a shape that sits behind the words — block, plate, bar, pill, card,
 * badge, burst, tag, bubble, scrim, banner — so the only questions ever asked about text
 * were what shape holds it and where that shape goes.
 *
 * ⚠️ MEASURED across 214 ads generated in sixty days: pill 135, highlight blocks 91,
 * plate 21, bare type 17, handwritten 17, caption bar 11 — and four menu entries never
 * used once. Against that: all caps twice, emphasis on a single word twice, condensed
 * lettering never. Colour, weight and size were the entire vocabulary in play.
 */

import { describe, it, expect } from "vitest";
import { TYPE_TREATMENTS, partitionTypeByBusiness, renderTypeMenu } from "../typeMenu";

const TYPES = ["saas", "app", "ecommerce", "local_service"];

describe("the menu itself", () => {
  it("carries a real vocabulary rather than three entries", () => {
    expect(TYPE_TREATMENTS.length).toBeGreaterThanOrEqual(8);
  });

  it("gives every setting an id and the craft behind it", () => {
    for (const t of TYPE_TREATMENTS) {
      expect(t.id, JSON.stringify(t)).toBeTruthy();
      expect(t.craft.length, t.id).toBeGreaterThan(40);
    }
  });

  it("has no duplicate ids, because an id is how the art director names its pick", () => {
    const ids = TYPE_TREATMENTS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("names the three tools that were missing from the output entirely", () => {
    // Case, width and single-word emphasis appeared in about one per cent of what we
    // shipped. Each now has a setting of its own rather than being left to inference.
    const ids = TYPE_TREATMENTS.map((t) => t.id).join(" | ");
    expect(ids).toMatch(/caps/i);
    expect(ids).toMatch(/condensed/i);
    expect(ids).toMatch(/one word carries it/i);
  });

  it("describes letters, never containers", () => {
    // ⚠️ THE WHOLE POINT. A container word here would collapse this axis back into the
    // one below it, which is the failure being fixed. It is also how this pipeline gets
    // its own instructions drawn: "Progress bar" came back as those two words rendered.
    for (const t of TYPE_TREATMENTS) {
      for (const container of [/\bpill\b/i, /\bbanner\b/i, /\bplate\b/i, /\bbadge\b/i, /\bcard\b/i, /\bburst\b/i]) {
        expect(t.craft, t.id).not.toMatch(container);
      }
    }
  });
});

describe("sorted per business, never shortened", () => {
  it("partitions the whole menu for every business type", () => {
    // Same contract as partitionFinishesByAwareness: a florist occasionally wants what a
    // SaaS usually wants, and a menu that removes options produces four kinds of ad.
    for (const type of TYPES) {
      const { fits, stretch } = partitionTypeByBusiness(type);
      expect(fits.length + stretch.length, type).toBe(TYPE_TREATMENTS.length);
      expect(fits.length, type).toBeGreaterThan(0);
      expect(stretch.length, type).toBeGreaterThan(0);
    }
  });

  it("gives software the big, few-word settings", () => {
    // The picture is already a screen carrying dozens of small labels, so the ad's own
    // words win by being the opposite of what they sit beside.
    for (const type of ["saas", "app"]) {
      const ids = partitionTypeByBusiness(type).fits.map((t) => t.id);
      expect(ids, type).toContain("condensed and tall");
      expect(ids, type).toContain("caps, wide and heavy");
      expect(ids, type).not.toContain("hand-lettered");
    }
  });

  it("gives a shop the settings that hand the frame to the product", () => {
    const ids = partitionTypeByBusiness("ecommerce").fits.map((t) => t.id);
    expect(ids).toContain("editorial serif");
    expect(ids).toContain("small and quiet");
  });

  it("gives a local service the settings that read as a person", () => {
    const ids = partitionTypeByBusiness("local_service").fits.map((t) => t.id);
    expect(ids).toContain("hand-lettered");
    expect(ids).toContain("one word carries it");
  });

  it("states a reason for every business type", () => {
    // ⚠️ THE REASON IS LOAD-BEARING. A bare list of preferred settings reads as a taste
    // ranking and loses to whatever the shot wants; a reason the art director can apply
    // is what makes the choice hold once the brief compresses into one paragraph.
    for (const type of TYPES) {
      expect(partitionTypeByBusiness(type).reason.length, type).toBeGreaterThan(60);
    }
  });

  it("falls back to the shop's sorting for an unknown type", () => {
    expect(partitionTypeByBusiness("something-else").fits.map((t) => t.id))
      .toEqual(partitionTypeByBusiness("ecommerce").fits.map((t) => t.id));
  });
});

describe("the block that reaches the brief", () => {
  it("renders the fits, then the stretch with its reason", () => {
    const out = renderTypeMenu({ businessType: "saas" });
    expect(out).toContain("[HOW THE WORDS ARE SET — PICK ONE]");
    expect(out).toContain("condensed and tall");
    expect(out).toMatch(/A stretch for this kind of business, because/);
    // Still offered, never removed.
    expect(out).toContain("hand-lettered");
  });

  it("says out loud that this is not the same question as the container", () => {
    // Left implicit, "how the words are set" collapses into "what shape holds them" and
    // the whole axis buys nothing — which is how the container menu became the only
    // answer in the first place.
    expect(renderTypeMenu({ businessType: "ecommerce" }))
      .toMatch(/a different question from what sits behind the words/i);
  });

  it("sorts differently for a shop than for a SaaS", () => {
    const saas = renderTypeMenu({ businessType: "saas" });
    const shop = renderTypeMenu({ businessType: "ecommerce" });
    expect(saas).not.toBe(shop);
  });

  it("returns nothing when the business type is unknown, so the block drops", () => {
    expect(renderTypeMenu({})).toBe("");
    expect(renderTypeMenu({ businessType: null })).toBe("");
  });
});

describe("the art director names its pick", () => {
  it("offers a setting whose id fits the schema's ceiling", async () => {
    // ⚠️ `type_setting` is capped at 60 characters, and this file has twice lost a whole
    // ad to a schema constraint that tripped. Every id has to fit comfortably under it.
    for (const t of TYPE_TREATMENTS) {
      expect(t.id.length, t.id).toBeLessThan(40);
    }
  });

  it("keeps every id free of quotation marks, which are delimiters in the scene", async () => {
    for (const t of TYPE_TREATMENTS) expect(t.id).not.toMatch(/["']/);
  });
});
