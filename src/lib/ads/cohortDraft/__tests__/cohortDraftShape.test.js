import { describe, it, expect } from "vitest";
import {
  normalizeOverlay,
  OVERLAY_TEXT_MAX,
  ROW_KEYS,
  WRITABLE_ROW_KEYS,
  isRowFilled,
  deriveStatus,
  reconcileStatuses,
  isRowLocked,
  toggleLock,
  setLock,
  deriveCounts,
  applyRowUpdate,
  mergeCopy,
  makeBlankCreative,
  seedCreatives,
  validateCreative,
} from "../cohortDraftShape";

const blank = makeBlankCreative({ ad_index: 0 });

const filled = {
  ad_index: 1,
  ad_set_role: "cold",
  angle: { label: "Problem-aware", framework: "PAS", awareness_level: "problem" },
  landing_url: "https://example.com/skin",
  asset_id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  cta: "SHOP_NOW",
  copy: {
    primary_texts: [{ text: "Calm sensitive skin in 7 days." }],
    headlines: [{ text: "Made for sensitive skin" }],
    descriptions: [{ text: "Risk-free 30-day guarantee" }],
  },
  status: "in_progress",
};

// ── isRowFilled ──────────────────────────────────────────────────────────

describe("isRowFilled", () => {
  it("returns false for every row on a blank creative", () => {
    for (const k of ROW_KEYS) {
      expect(isRowFilled(blank, k), `blank ${k} should be empty`).toBe(false);
    }
  });

  it("returns true for every row on a fully populated creative", () => {
    for (const k of ROW_KEYS) {
      expect(isRowFilled(filled, k), `filled ${k} should be true`).toBe(true);
    }
  });

  it("considers a landing_url with only whitespace as empty", () => {
    expect(isRowFilled({ ...filled, landing_url: "   " }, "landing_url")).toBe(false);
  });

  it("considers angle filled when label OR framework is present", () => {
    expect(isRowFilled({ ...filled, angle: { label: "x" } }, "angle")).toBe(true);
    expect(isRowFilled({ ...filled, angle: { framework: "PAS" } }, "angle")).toBe(true);
    expect(isRowFilled({ ...filled, angle: {} }, "angle")).toBe(false);
  });

  it("considers copy filled only when both primary_text + headline exist", () => {
    const onlyPrimary = { ...filled, copy: { primary_texts: [{ text: "x" }], headlines: [], descriptions: [] } };
    const onlyHeadline = { ...filled, copy: { primary_texts: [], headlines: [{ text: "y" }], descriptions: [] } };
    expect(isRowFilled(onlyPrimary, "copy")).toBe(false);
    expect(isRowFilled(onlyHeadline, "copy")).toBe(false);
  });

  it("returns false for unknown row keys", () => {
    expect(isRowFilled(filled, "unknown")).toBe(false);
  });

  it("name_override is writable but NOT a completeness key (stays out of ROW_KEYS)", () => {
    expect(ROW_KEYS).not.toContain("name_override");
    expect(WRITABLE_ROW_KEYS).toContain("name_override");
    // A blank ad without a name_override is still 'empty' — the name never gates fill.
    expect(isRowFilled(blank, "name_override")).toBe(false);
  });
});

describe("applyRowUpdate — name_override", () => {
  it("sets a trimmed override and clears on blank, without touching status inputs", () => {
    const named = applyRowUpdate(filled, "name_override", "  Hero ad  ");
    expect(named.name_override).toBe("Hero ad");
    expect(named.angle).toEqual(filled.angle); // rename doesn't disturb content
    const cleared = applyRowUpdate(named, "name_override", "   ");
    expect(cleared.name_override).toBeNull();
  });
});

// ── deriveStatus ─────────────────────────────────────────────────────────

describe("deriveStatus", () => {
  it("empty when nothing filled", () => {
    expect(deriveStatus(blank)).toBe("empty");
  });

  it("complete when all required rows filled", () => {
    expect(deriveStatus(filled)).toBe("complete");
  });

  it("in_progress when some rows filled but not all required", () => {
    const partial = { ...filled, cta: null };
    expect(deriveStatus(partial)).toBe("in_progress");
  });

  it("complete does NOT require description (optional row)", () => {
    const noDesc = {
      ...filled,
      copy: { ...filled.copy, descriptions: [] },
    };
    expect(deriveStatus(noDesc)).toBe("complete");
  });

  it("returns empty for null input", () => {
    expect(deriveStatus(null)).toBe("empty");
  });
});

// ── reconcileStatuses ────────────────────────────────────────────────────

describe("reconcileStatuses", () => {
  it("rewrites status on every creative based on actual content", () => {
    const input = [
      { ...filled, status: "empty" },         // mislabeled
      { ...blank, status: "complete" },        // mislabeled
    ];
    const out = reconcileStatuses(input);
    expect(out[0].status).toBe("complete");
    expect(out[1].status).toBe("empty");
  });

  it("returns empty array for non-array input", () => {
    expect(reconcileStatuses(null)).toEqual([]);
    expect(reconcileStatuses(undefined)).toEqual([]);
  });

  it("does not mutate input", () => {
    const input = [{ ...filled, status: "empty" }];
    const before = JSON.parse(JSON.stringify(input));
    reconcileStatuses(input);
    expect(input).toEqual(before);
  });
});

// ── Lock helpers ─────────────────────────────────────────────────────────

describe("isRowLocked / toggleLock / setLock", () => {
  it("defaults to unlocked when state has no entry", () => {
    expect(isRowLocked({}, 0, "angle")).toBe(false);
    expect(isRowLocked(null, 0, "angle")).toBe(false);
  });

  it("toggleLock flips the boolean", () => {
    const s1 = toggleLock({}, 0, "angle");
    expect(s1["0"].angle).toBe(true);
    const s2 = toggleLock(s1, 0, "angle");
    expect(s2["0"].angle).toBe(false);
  });

  it("setLock assigns explicitly", () => {
    const s = setLock({}, 1, "landing_url", true);
    expect(s["1"].landing_url).toBe(true);
    const s2 = setLock(s, 1, "landing_url", false);
    expect(s2["1"].landing_url).toBe(false);
  });

  it("ignores unknown row_keys (no-op)", () => {
    const s = toggleLock({}, 0, "not_a_row");
    expect(s).toEqual({});
  });

  it("isRowLocked handles both numeric and string ad_index keys", () => {
    expect(isRowLocked({ "0": { angle: true } }, 0, "angle")).toBe(true);
    expect(isRowLocked({ 1: { angle: true } }, 1, "angle")).toBe(true);
  });

  it("does not mutate input on toggleLock or setLock", () => {
    const original = { "0": { angle: true } };
    const snap = JSON.parse(JSON.stringify(original));
    toggleLock(original, 0, "angle");
    setLock(original, 1, "landing_url", true);
    expect(original).toEqual(snap);
  });
});

// ── deriveCounts ─────────────────────────────────────────────────────────

describe("deriveCounts", () => {
  it("returns zeros for empty array", () => {
    expect(deriveCounts([])).toEqual({
      total: 0, complete: 0, in_progress: 0, empty: 0, allComplete: false,
    });
  });

  it("counts each status correctly", () => {
    const creatives = [
      { ...blank, ad_index: 0 },                                       // empty
      { ...filled, ad_index: 1 },                                       // complete
      { ...filled, ad_index: 2, cta: null, status: "in_progress" },     // in_progress
    ];
    const counts = deriveCounts(creatives);
    expect(counts.total).toBe(3);
    expect(counts.complete).toBe(1);
    expect(counts.in_progress).toBe(1);
    expect(counts.empty).toBe(1);
    expect(counts.allComplete).toBe(false);
  });

  it("allComplete true when every creative is complete", () => {
    const counts = deriveCounts([filled, { ...filled, ad_index: 2 }]);
    expect(counts.allComplete).toBe(true);
  });
});

// ── applyRowUpdate ───────────────────────────────────────────────────────

describe("applyRowUpdate", () => {
  it("updates angle and re-derives status", () => {
    const updated = applyRowUpdate(blank, "angle", { label: "Problem-aware" });
    expect(updated.angle.label).toBe("Problem-aware");
    expect(updated.status).toBe("in_progress");
  });

  it("updates landing_url string", () => {
    const updated = applyRowUpdate(blank, "landing_url", "https://example.com");
    expect(updated.landing_url).toBe("https://example.com");
  });

  it("updates asset_id from rowKey 'asset'", () => {
    const updated = applyRowUpdate(blank, "asset", "aaaa-uuid");
    expect(updated.asset_id).toBe("aaaa-uuid");
  });

  it("updates cta", () => {
    const updated = applyRowUpdate(blank, "cta", "SHOP_NOW");
    expect(updated.cta).toBe("SHOP_NOW");
  });

  it("merges copy patches (replaces sub-arrays present in patch)", () => {
    const start = applyRowUpdate(blank, "copy", {
      primary_texts: [{ text: "P1" }],
      headlines: [{ text: "H1" }],
    });
    expect(start.copy.primary_texts).toEqual([{ text: "P1" }]);
    expect(start.copy.headlines).toEqual([{ text: "H1" }]);
    expect(start.copy.descriptions).toEqual([]);

    const updated = applyRowUpdate(start, "copy", {
      primary_texts: [{ text: "P2" }, { text: "P3" }],
      // headlines omitted → preserved
    });
    expect(updated.copy.primary_texts).toHaveLength(2);
    expect(updated.copy.headlines).toEqual([{ text: "H1" }]);
  });

  it("does nothing for unknown rowKey", () => {
    const before = JSON.parse(JSON.stringify(filled));
    const after = applyRowUpdate(filled, "unknown", "x");
    expect(after).toEqual(before);
  });

  it("re-derives status to 'complete' when last required row fills in", () => {
    const almost = applyRowUpdate(blank, "angle", { label: "A" });
    expect(almost.status).toBe("in_progress");
    const withAsset = applyRowUpdate(almost, "asset", "uuid");
    const withCta = applyRowUpdate(withAsset, "cta", "SHOP_NOW");
    const withCopy = applyRowUpdate(withCta, "copy", {
      primary_texts: [{ text: "P" }],
      headlines: [{ text: "H" }],
    });
    expect(withCopy.status).toBe("complete");
  });
});

// ── mergeCopy ────────────────────────────────────────────────────────────

describe("mergeCopy", () => {
  it("returns clean shape when nothing is supplied", () => {
    const result = mergeCopy(null, null);
    expect(result).toEqual({ primary_texts: [], headlines: [], descriptions: [] });
  });

  it("preserves existing arrays not present in patch", () => {
    const existing = { primary_texts: [{ text: "P" }], headlines: [], descriptions: [{ text: "D" }] };
    const patched = mergeCopy(existing, { headlines: [{ text: "H" }] });
    expect(patched.primary_texts).toEqual([{ text: "P" }]);
    expect(patched.headlines).toEqual([{ text: "H" }]);
    expect(patched.descriptions).toEqual([{ text: "D" }]);
  });
});

// ── makeBlankCreative + seedCreatives ────────────────────────────────────

describe("makeBlankCreative", () => {
  it("creates a creative with ad_index + role + empty status", () => {
    const c = makeBlankCreative({ ad_index: 5, ad_set_role: "retargeting" });
    expect(c.ad_index).toBe(5);
    expect(c.ad_set_role).toBe("retargeting");
    expect(c.status).toBe("empty");
    expect(c.copy.primary_texts).toEqual([]);
  });

  it("defaults role to 'cold'", () => {
    const c = makeBlankCreative({ ad_index: 0 });
    expect(c.ad_set_role).toBe("cold");
  });

  it("defaults ad_set_index to 0 (the consolidated set) and honors an explicit one", () => {
    expect(makeBlankCreative({ ad_index: 0 }).ad_set_index).toBe(0);
    expect(makeBlankCreative({ ad_index: 0, ad_set_index: 2 }).ad_set_index).toBe(2);
  });
});

describe("seedCreatives", () => {
  it("flat-maps groups → indexed creatives", () => {
    const cs = seedCreatives([
      { role: "cold", count: 2 },
      { role: "retargeting", count: 1 },
    ]);
    expect(cs).toHaveLength(3);
    expect(cs[0].ad_set_role).toBe("cold");
    expect(cs[1].ad_set_role).toBe("cold");
    expect(cs[2].ad_set_role).toBe("retargeting");
    expect(cs.map((c) => c.ad_index)).toEqual([0, 1, 2]);
    // Each group is one ad set → its position stamps ad_set_index.
    expect(cs.map((c) => c.ad_set_index)).toEqual([0, 0, 1]);
  });

  it("returns empty array on no groups", () => {
    expect(seedCreatives([])).toEqual([]);
    expect(seedCreatives(null)).toEqual([]);
  });
});

// ── validateCreative ─────────────────────────────────────────────────────

describe("validateCreative", () => {
  it("accepts a well-shaped creative", () => {
    expect(validateCreative(filled).valid).toBe(true);
    expect(validateCreative(blank).valid).toBe(true);
  });

  it("rejects non-object", () => {
    expect(validateCreative(null).valid).toBe(false);
    expect(validateCreative("string").valid).toBe(false);
  });

  it("rejects non-number ad_index", () => {
    const v = validateCreative({ ...blank, ad_index: "0" });
    expect(v.valid).toBe(false);
    expect(v.reason).toMatch(/ad_index/);
  });

  it("rejects non-string cta when present", () => {
    const v = validateCreative({ ...blank, cta: 5 });
    expect(v.valid).toBe(false);
    expect(v.reason).toMatch(/cta/);
  });

  it("rejects non-object copy", () => {
    const v = validateCreative({ ...blank, copy: "not an object" });
    expect(v.valid).toBe(false);
  });
});

// ── Carousel (media_type + cards) ────────────────────────────────────────

describe("carousel creatives", () => {
  const uuid = (n) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}`;

  it("blank creative defaults to image media_type with empty cards", () => {
    expect(blank.media_type).toBe("image");
    expect(blank.cards).toEqual([]);
  });

  it("asset row is filled once >=2 cards carry an image", () => {
    const oneCard = { ...blank, media_type: "carousel", cards: [{ asset_id: uuid("a") }] };
    expect(isRowFilled(oneCard, "asset")).toBe(false);
    const twoCards = {
      ...blank,
      media_type: "carousel",
      cards: [{ asset_id: uuid("a") }, { asset_id: uuid("b") }],
    };
    expect(isRowFilled(twoCards, "asset")).toBe(true);
  });

  it("carousel copy row needs only the shared primary text (headline is per-card)", () => {
    const c = {
      ...blank,
      media_type: "carousel",
      copy: { primary_texts: [{ text: "Shared message" }], headlines: [], descriptions: [] },
    };
    expect(isRowFilled(c, "copy")).toBe(true);
  });

  it("image creative still requires both primary text and headline", () => {
    const c = {
      ...blank,
      copy: { primary_texts: [{ text: "Body" }], headlines: [], descriptions: [] },
    };
    expect(isRowFilled(c, "copy")).toBe(false);
  });

  it("a whole carousel bind reaches complete", () => {
    const bound = applyRowUpdate(
      applyRowUpdate(
        applyRowUpdate(
          { ...blank, media_type: "carousel" },
          "cards",
          [{ asset_id: uuid("a"), headline: "One" }, { asset_id: uuid("b"), headline: "Two" }],
        ),
        "cta",
        "SHOP_NOW",
      ),
      "copy",
      { primary_texts: [{ text: "Shop the range" }] },
    );
    const withAngle = applyRowUpdate(bound, "angle", { label: "Range" });
    expect(deriveStatus(withAngle)).toBe("complete");
  });

  it("normalizeCards trims, drops empties, and caps at 10", () => {
    const c = applyRowUpdate({ ...blank, media_type: "carousel" }, "cards", [
      { asset_id: uuid("a"), headline: "  Trim me  ", cta: "" },
      "not an object",
      ...Array.from({ length: 15 }, () => ({ asset_id: uuid("b") })),
    ]);
    expect(c.cards.length).toBe(10);
    expect(c.cards[0].headline).toBe("Trim me");
    expect(c.cards[0].cta).toBe(null);
  });

  it("validateCreative rejects a bad media_type and non-array cards", () => {
    expect(validateCreative({ ...blank, media_type: "gif" }).valid).toBe(false);
    expect(validateCreative({ ...blank, cards: "nope" }).valid).toBe(false);
    expect(validateCreative({ ...blank, media_type: "carousel", cards: [] }).valid).toBe(true);
  });

  it("media_type and cards are writable row keys", () => {
    expect(WRITABLE_ROW_KEYS).toContain("media_type");
    expect(WRITABLE_ROW_KEYS).toContain("cards");
  });
});

// ── text_placement ───────────────────────────────────────────────────────

describe("applyRowUpdate — text_placement", () => {
  it("records the owner as the one who ruled, in both directions", () => {
    // ⚠️ `scope: "ad"` is what stops the reason line claiming the owner changed
    // every ad when they flipped one switch.
    expect(applyRowUpdate(blank, "text_placement", true).text_placement)
      .toEqual({ setting: true, decided_by: "user", scope: "ad", reason: null });
    expect(applyRowUpdate(blank, "text_placement", false).text_placement)
      .toEqual({ setting: false, decided_by: "user", scope: "ad", reason: null });
  });

  // ⚠️ null is a real value here and it is NOT "off". It hands the call back to
  // the plan and then to the ad's own copy — the switch's "Back to Blot's call".
  it("clears back to nobody having ruled", () => {
    const set = applyRowUpdate(blank, "text_placement", true);
    expect(applyRowUpdate(set, "text_placement", null).text_placement).toBeNull();
  });

  it("is writable over the API and starts unset", () => {
    expect(WRITABLE_ROW_KEYS).toContain("text_placement");
    expect(blank.text_placement).toBeNull();
    // ⚠️ Not a REQUIRED row — an ad nobody has ruled on is complete.
    expect(ROW_KEYS).not.toContain("text_placement");
  });
});

/**
 * ⚠️ THE APPROVAL GATE'S WHOLE JOB IS THAT THE DRAWN WORDS ARE THE APPROVED WORDS.
 *
 * `normalizeOverlay` capped `text` at 80 characters with a bare slice. Live 2026-09-10
 * an owner approved an 89-character headline and 80 were stored, ending "You just ap".
 * Because recoverWords returns null the moment overlay.text exists, and a Regenerate
 * with overlayMode "keep" replays prior.text verbatim, the first regenerate on that ad
 * would have DRAWN "You just ap" onto the picture.
 *
 * ownerPictureWords.js had already settled the policy: "There is no length limit, and
 * there was never a reason for one." This slice quietly reimposed one.
 */
describe("normalizeOverlay does not silently rewrite approved words", () => {
  const LIVE = "Other AI tools still make you think. Blot builds the whole campaign. You just approve it.";

  it("stores a real approved headline whole", () => {
    expect(LIVE.length).toBe(89); // the actual live value, above the old 80 cap
    expect(normalizeOverlay({ text: LIVE }).text).toBe(LIVE);
  });

  it("never leaves a word cut in half when the backstop does fire", () => {
    // A runaway paragraph still gets bounded — but on a word, because a truncated word
    // reads as a bug while a truncated phrase reads as a phrase.
    const runaway = "word ".repeat(200).trim();
    const out = normalizeOverlay({ text: runaway }).text;
    expect(out.length).toBeLessThanOrEqual(OVERLAY_TEXT_MAX);
    expect(out.endsWith("word")).toBe(true);
    expect(out).not.toMatch(/\s$/);
  });

  it("keeps the callouts and reassurance the owner actually saw", () => {
    // "Cancel anytime" and "AGENCY-LEVEL RESULTS" are the live values; both fit easily,
    // and the point is that a normal phrase is never the thing a ceiling bites.
    const out = normalizeOverlay({
      text: "x",
      callouts: ["AGENCY-LEVEL RESULTS", "10x FASTER"],
      reassurance: "7-day free trial",
    });
    expect(out.callouts).toEqual(["AGENCY-LEVEL RESULTS", "10x FASTER"]);
    expect(out.reassurance).toBe("7-day free trial");
  });

  it("still stores nothing for a wordless ad", () => {
    expect(normalizeOverlay({ text: "   ", callouts: [] })).toBeNull();
    expect(normalizeOverlay(null)).toBeNull();
  });
});

describe("missingForComplete", () => {
  it("names the rows a bound box still needs, by the same rule as deriveStatus", async () => {
    const { missingForComplete, deriveStatus } = await import("../cohortDraftShape");
    const bound = {
      angle: { label: "Straight answers" }, asset_id: "a1", cta: null,
      copy: { primary_texts: [{ text: "Ask Blot.", length: 9 }], headlines: [{ text: "Plain answers", length: 13 }], descriptions: [] },
    };
    expect(missingForComplete(bound)).toEqual(["cta"]);
    expect(deriveStatus(bound)).not.toBe("complete");
    expect(missingForComplete({ ...bound, cta: "SHOP_NOW" })).toEqual([]);
    expect(deriveStatus({ ...bound, cta: "SHOP_NOW" })).toBe("complete");
  });
});
