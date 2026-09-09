/**
 * What happens to the WORDS on an ad when you redraw its picture.
 *
 * Before this existed, every redraw was silently wordless: regenerateAdMedia
 * passed no directed text, so an ad that shipped saying "Pads that match your
 * home" came back as an on-brand, well-composed, silent photograph. The words
 * weren't recoverable either — overlay_text lived only inside one build's brief
 * map and was never stored on the box.
 */

import { describe, it, expect } from "vitest";
import { resolveOverlay, nextOverlay, describePriorShot, recoverWords } from "../regenerateAdMedia";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";
import { applyBind, applyRowUpdate, normalizeOverlay } from "@/lib/ads/cohortDraft/cohortDraftShape";

const BOX = {
  ad_index: 0,
  overlay: { text: "Pads that match your home", callouts: ["MACHINE WASHABLE"], reassurance: "Free returns" },
};

describe("resolveOverlay", () => {
  it("keeps the ad's words by default — a redraw is a new picture, not a new ad", () => {
    expect(resolveOverlay({ box: BOX })).toEqual({
      directedOverlayText: "Pads that match your home",
      directedCallouts: ["MACHINE WASHABLE"],
      directedReassurance: "Free returns",
    });
  });

  it("carries the callouts and the line low in the frame too, not just the headline", () => {
    const out = resolveOverlay({ box: BOX, overlayMode: "keep" });
    expect(out.directedCallouts).toEqual(["MACHINE WASHABLE"]);
    expect(out.directedReassurance).toBe("Free returns");
  });

  it("suppresses text entirely on 'none'", () => {
    expect(resolveOverlay({ box: BOX, overlayMode: "none" })).toEqual({ suppressOverlayText: true });
  });

  it("hands the art director a blank on 'new', so it writes to the shot it designs", () => {
    expect(resolveOverlay({ box: BOX, overlayMode: "new" })).toEqual({});
  });

  it("uses the user's exact words when they gave them", () => {
    const out = resolveOverlay({ box: BOX, overlayMode: "new", overlayText: "25% OFF" });
    expect(out.directedOverlayText).toBe("25% OFF");
  });

  it("does not invent words for an ad that never had any", () => {
    const out = resolveOverlay({ box: { ad_index: 1 } });
    expect(out.directedOverlayText).toBeNull();
    expect(out.directedCallouts).toEqual([]);
  });
});

describe("nextOverlay", () => {
  it("leaves the record alone when the words are kept", () => {
    expect(nextOverlay({ box: BOX, overlayMode: "keep" })).toBeUndefined();
  });

  it("CLEARS the record when new words were written but not read back", () => {
    // The art director put words in the shot that we never see. Keeping the old
    // record would make a later "keep the words" replay text the image doesn't
    // show — worse than having no record at all.
    expect(nextOverlay({ box: BOX, overlayMode: "new" })).toBeNull();
  });

  it("records the user's replacement words", () => {
    expect(nextOverlay({ box: BOX, overlayMode: "new", overlayText: "25% OFF" }))
      .toEqual({ text: "25% OFF", callouts: [], reassurance: null });
  });

  it("clears the record when the redraw was asked to be wordless", () => {
    expect(nextOverlay({ box: BOX, overlayMode: "none" })).toBeNull();
  });
});

describe("overlay persistence on the box", () => {
  it("is stored at bind time so a later redraw can read it", () => {
    const bound = applyBind(
      { ad_index: 0 },
      { angle: { label: "x" }, asset_id: "a", overlay: { text: "50% OFF", callouts: [], reassurance: "Free returns" } },
    );
    expect(bound.overlay).toEqual({ text: "50% OFF", callouts: [], reassurance: "Free returns" });
  });

  it("stores nothing for a wordless ad rather than an empty husk", () => {
    const bound = applyBind({ ad_index: 0 }, { asset_id: "a", overlay: { text: null, callouts: [], reassurance: null } });
    expect(bound.overlay).toBeNull();
  });

  it("does NOT count toward completeness — it describes the picture, it isn't a row", () => {
    const withWords = applyBind({ ad_index: 0 }, { overlay: { text: "50% OFF" } });
    // angle/asset/reassurance/copy are all still missing, so this is not a complete ad.
    expect(withWords.status).not.toBe("complete");
  });

  it("is writable as its own row, so an approved redraw can update it", () => {
    const next = applyRowUpdate(BOX, "overlay", { text: "25% OFF", callouts: [], reassurance: null });
    expect(next.overlay).toEqual({ text: "25% OFF", callouts: [], reassurance: null });
  });

  it("clears cleanly when a redraw wrote words we can't read back", () => {
    expect(applyRowUpdate(BOX, "overlay", null).overlay).toBeNull();
  });
});

describe("normalizeOverlay", () => {
  it("trims, caps callouts at 2, and drops empties", () => {
    expect(normalizeOverlay({ text: "  hi  ", callouts: ["a", "", "b", "c"], reassurance: "  " }))
      .toEqual({ text: "hi", callouts: ["a", "b"], reassurance: null });
  });

  it("returns null when there is nothing to record", () => {
    expect(normalizeOverlay({ text: "", callouts: [], reassurance: null })).toBeNull();
    expect(normalizeOverlay(null)).toBeNull();
  });
});

describe("an ad with no overlay record (built before the box stored one)", () => {
  it("has nothing to keep, so 'keep' carries no words", () => {
    // Every ad built before this field existed is in this state. The redraw comes
    // back clean, and the only signal is the picture itself — which is why the
    // tool has to report words_carried instead of letting the model assume.
    const out = resolveOverlay({ box: { ad_index: 0, overlay: null }, overlayMode: "keep" });
    expect(out.directedOverlayText).toBeNull();
  });

  it("does not silently substitute the ad's Meta headline for what the image said", () => {
    // "A pee pad worth showing off" is the Meta headline; the image said "Pads
    // that match your home". Stamping one in place of the other is not "keeping
    // the words", it's quietly changing the ad.
    const box = { ad_index: 0, overlay: null, copy: { headlines: [{ text: "A pee pad worth showing off" }] } };
    expect(resolveOverlay({ box, overlayMode: "keep" }).directedOverlayText).toBeNull();
  });
});

describe("what the redraw is replacing", () => {
  const asset = (generation_prompt) => ({
    from: () => ({ select: () => ({ eq: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: { generation_prompt } }),
    }) }) }) }),
  });

  it("strips the identity lock, which is the same sentence on every ad", async () => {
    const lock = "Keep a product shown in the provided image exactly as it is — keep its design "
      + "exactly as shown: same colors, materials, pattern, and label. Do not redesign it. It can "
      + "be posed however the shot needs. ";
    const out = await describePriorShot(asset(`${lock}A before/after split in a living room.`), "u", { asset_id: "a" });
    expect(out).toBe("A before/after split in a living room.");
  });

  // The lock's wording follows what the business sells. A stripper that matched
  // only the ecommerce sentence would silently stop working for everyone else,
  // and the leftover lock would eat the anti-repetition budget.
  it("strips the lock for a service business too", async () => {
    const lock = "Keep this business's own work shown in the provided image exactly as it is — "
      + "keep it exactly as shown: the same arrangement, materials, colours and styling. Do not "
      + "redesign it. It can be posed however the shot needs. ";
    const out = await describePriorShot(asset(`${lock}A garland down a staircase.`), "u", { asset_id: "a" });
    expect(out).toBe("A garland down a staircase.");
  });

  it("strips the lock for software", async () => {
    const lock = "Keep an interface shown in the provided image exactly as it is — keep its "
      + "layout, its own text, and its colours exactly as shown. Do not redesign it. It can be "
      + "posed however the shot needs. ";
    const out = await describePriorShot(asset(`${lock}One panel of the dashboard.`), "u", { asset_id: "a" });
    expect(out).toBe("One panel of the dashboard.");
  });

  it("leaves a prompt that never had a lock alone", async () => {
    const out = await describePriorShot(asset("A garland down a staircase."), "u", { asset_id: "a" });
    expect(out).toBe("A garland down a staircase.");
  });

  it("returns null when the ad has no image yet", async () => {
    expect(await describePriorShot(asset("x"), "u", {})).toBeNull();
  });

  it("returns null when nothing was saved, rather than failing the redraw", async () => {
    expect(await describePriorShot(asset(null), "u", { asset_id: "a" })).toBeNull();
  });

  it("survives a read error", async () => {
    const boom = { from: () => { throw new Error("db down"); } };
    expect(await describePriorShot(boom, "u", { asset_id: "a" })).toBeNull();
  });

  it("caps the excerpt so it can't eat the brief", async () => {
    const out = await describePriorShot(asset("z".repeat(5000)), "u", { asset_id: "a" });
    expect(out.length).toBeLessThanOrEqual(600);
  });
});

describe("the art director is told not to repeat the shot it is replacing", () => {
  it("names the prior shot and forbids a variation of it", () => {
    const p = buildArtDirectorPrompt({
      angle: { label: "x" },
      replacingDirection: "A before/after split in a living room.",
    });
    expect(p).toContain("THE VERSION YOU ARE REPLACING");
    expect(p).toContain("A before/after split in a living room.");
    expect(p).toMatch(/if that one was a before\/after, this one is\s+not/);
  });

  it("says nothing about a prior shot on a first build", () => {
    expect(buildArtDirectorPrompt({ angle: { label: "x" } })).not.toContain("REPLACING");
  });
});

describe("recovering the words at generation time", () => {
  const sb = (url) => ({
    from: () => ({ select: () => ({ in: () => ({ eq: async () => ({ data: [{ id: "a", url }] }) }) }) }),
  });
  const args = { supabase: sb("https://img"), userId: "u", overlayMode: "keep", overlayText: null };

  it("skips the read when the ad already remembers its words", async () => {
    expect(await recoverWords({ ...args, box: BOX })).toBeNull();
  });

  it("skips the read when the user gave explicit words", async () => {
    expect(await recoverWords({ ...args, box: { asset_id: "a" }, overlayText: "25% OFF" })).toBeNull();
  });

  it("skips the read when the words are not being kept", async () => {
    for (const overlayMode of ["new", "none"]) {
      expect(await recoverWords({ ...args, box: { asset_id: "a" }, overlayMode })).toBeNull();
    }
  });

  it("skips the read when there is no picture to read", async () => {
    expect(await recoverWords({ ...args, box: {} })).toBeNull();
  });
});

describe("persisting what was recovered", () => {
  const recovered = { text: "1,000s of pet parents switched", callouts: [], reassurance: null };

  it("writes recovered words down, so the ad never needs reading twice", () => {
    expect(nextOverlay({ box: { ad_index: 0 }, overlayMode: "keep", recovered })).toEqual(recovered);
  });

  it("still writes nothing when the ad already remembered its own words", () => {
    expect(nextOverlay({ box: BOX, overlayMode: "keep", recovered: null })).toBeUndefined();
  });

  it("the user's explicit words outrank anything recovered", () => {
    const out = nextOverlay({ box: BOX, overlayMode: "keep", overlayText: "25% OFF", recovered });
    expect(out.text).toBe("25% OFF");
  });

  it("a wordless redraw still clears the record, recovery or not", () => {
    expect(nextOverlay({ box: BOX, overlayMode: "none", recovered })).toBeNull();
  });
});
