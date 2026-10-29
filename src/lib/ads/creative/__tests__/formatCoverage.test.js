import { describe, it, expect, vi } from "vitest";
import { readFormatCoverage, renderFormatCoverageBlock } from "../formatCoverage";
import { fakeDraftDb } from "@/lib/ads/cohortDraft/__tests__/fakeDraftDb";

const PRODUCT = "30c30257-8733-4b3d-8b51-0d28a0e91558";

/**
 * Supabase double shaped like the REAL data: plans carry the product under
 * plan_data.product_focus.product_id, and each plan's ads live in the draft store
 * (fakeDraftDb), so the production code runs two reads — see the header in formatCoverage.
 */
function sb({ plans = [], cohorts = [], plansError = null } = {}) {
  const calls = { inIds: null };
  const db = fakeDraftDb({
    drafts: cohorts.map((c) => ({ user_id: "u1", ...c })),
    other: (table) => {
      if (table !== "campaign_plans") throw new Error(`unexpected table ${table}`);
      const q = {
        select: () => q, eq: () => q, order: () => q,
        limit: () => Promise.resolve({ data: plans, error: plansError }),
      };
      return q;
    },
  });
  const api = {
    from(table) {
      const q = db.from(table);
      if (table !== "ad_creatives") return q;
      const inner = q.in.bind(q);
      q.in = (col, ids) => { if (col === "plan_id") calls.inIds = ids; return inner(col, ids); };
      return q;
    },
  };
  return { api, calls };
}

const plan = (id, status, productId = PRODUCT) => ({
  id, status, plan_data: { product_focus: { product_id: productId, name: "Leo Bed" } },
});
const withAsset = (format, label) => ({
  asset_id: `asset-${label}`, media_type: format, angle: { label },
});

describe("readFormatCoverage", () => {
  it("counts what reached Meta separately from what was only drafted", async () => {
    const { api } = sb({
      plans: [plan("p1", "live"), plan("p2", "draft")],
      cohorts: [
        { plan_id: "p1", creatives: [withAsset("image", "Design"), withAsset("image", "Proof")] },
        { plan_id: "p2", creatives: [withAsset("video", "Design")] },
      ],
    });
    const out = await readFormatCoverage(api, "u1", PRODUCT);
    expect(out.tested).toEqual({ image: 2 });
    expect(out.drafted).toEqual({ video: 1 });
    expect(out.campaigns).toBe(2);
  });

  // ⚠️ Drafting is not testing. A video that never launched must not read as
  // "video didn't work" — that is a different conversation.
  it("does not report a drafted format as tested", async () => {
    const { api } = sb({
      plans: [plan("p1", "draft")],
      cohorts: [{ plan_id: "p1", creatives: [withAsset("video", "Design")] }],
    });
    const out = await readFormatCoverage(api, "u1", PRODUCT);
    expect(out.tested.video).toBeUndefined();
    expect(out.drafted.video).toBe(1);
  });

  // An ad with no picture was never made, whatever the plan says it would be.
  it("ignores creatives that were never actually generated", async () => {
    const { api } = sb({
      plans: [plan("p1", "live")],
      cohorts: [{ plan_id: "p1", creatives: [{ media_type: "video", angle: { label: "Untouched" } }] }],
    });
    const out = await readFormatCoverage(api, "u1", PRODUCT);
    expect(out.tested).toEqual({});
    expect(out.angles).toEqual([]);
  });

  it("counts a carousel by its cards, which is where its media lives", async () => {
    const { api } = sb({
      plans: [plan("p1", "live")],
      cohorts: [{ plan_id: "p1", creatives: [{ media_type: "carousel", cards: [{ asset_id: "a" }, { asset_id: "b" }], angle: { label: "Range" } }] }],
    });
    const out = await readFormatCoverage(api, "u1", PRODUCT);
    expect(out.tested).toEqual({ carousel: 1 });
  });

  it("ignores other products' plans", async () => {
    const { api } = sb({
      plans: [plan("p1", "live", "some-other-product")],
      cohorts: [{ plan_id: "p1", creatives: [withAsset("image", "X")] }],
    });
    const out = await readFormatCoverage(api, "u1", PRODUCT);
    expect(out.campaigns).toBe(0);
    expect(out.untriedFormats).toEqual(["image", "video", "carousel"]);
  });

  it("skips the cohort query entirely when the product has no plans", async () => {
    const { api, calls } = sb({ plans: [plan("p1", "live", "other")] });
    await readFormatCoverage(api, "u1", PRODUCT);
    expect(calls.inIds).toBeNull();
  });

  it("falls back to the angle's intended format when media_type is unset", async () => {
    const { api } = sb({
      plans: [plan("p1", "live")],
      cohorts: [{ plan_id: "p1", creatives: [{ asset_id: "a", angle: { label: "Design", recommended_format: "video" } }] }],
    });
    const out = await readFormatCoverage(api, "u1", PRODUCT);
    expect(out.tested).toEqual({ video: 1 });
  });

  it("names the formats never tried, which is the gap worth acting on", async () => {
    const { api } = sb({
      plans: [plan("p1", "live")],
      cohorts: [{ plan_id: "p1", creatives: [withAsset("image", "Design")] }],
    });
    const out = await readFormatCoverage(api, "u1", PRODUCT);
    expect(out.untriedFormats).toEqual(["video", "carousel"]);
  });

  it("returns null on a read error rather than pretending nothing was tested", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { api } = sb({ plansError: { message: "db down" } });
    expect(await readFormatCoverage(api, "u1", PRODUCT)).toBeNull();
    spy.mockRestore();
  });

  it("is safe on missing arguments", async () => {
    const { api } = sb();
    expect(await readFormatCoverage(api, "u1", null)).toBeNull();
    expect(await readFormatCoverage(null, "u1", PRODUCT)).toBeNull();
  });
});

describe("renderFormatCoverageBlock", () => {
  it("says plainly when nothing has been built", () => {
    const block = renderFormatCoverageBlock({ tested: {}, drafted: {}, angles: [], campaigns: 0, untriedFormats: [] }, "Leo Bed");
    expect(block).toMatch(/No ads have been built for Leo Bed yet/);
  });

  it("separates what ran from what only got drafted", () => {
    const block = renderFormatCoverageBlock({
      tested: { image: 3 }, drafted: { video: 1 }, angles: [], campaigns: 2, untriedFormats: ["carousel"],
    }, "Leo Bed");
    expect(block).toMatch(/has run in Meta: 3 images/);
    expect(block).toMatch(/Built but never launched: 1 video/);
    expect(block).toMatch(/Drafting is not a test/);
    // ⚠️ NOT offered as untried any more: carousel is switched off, and the whole
    // point of this filter (see the describe below) is that "never tried" reads as
    // an invitation. Pointing Blot at a door that does not open is how it proposed
    // a carousel that then failed to draft and stalled a live campaign.
    expect(block).not.toMatch(/Never tried in any form:.*carousel/);
  });

  it("shows angle x format, where the real gap usually is", () => {
    const block = renderFormatCoverageBlock({
      tested: { image: 2 }, drafted: {}, campaigns: 1, untriedFormats: ["video", "carousel"],
      angles: [
        { label: "Design-forward", format: "image", reachedMeta: true },
        { label: "Design-forward", format: "video", reachedMeta: true },
        { label: "Quality proof", format: "image", reachedMeta: true },
      ],
    }, "Leo Bed");
    expect(block).toMatch(/Design-forward: image, video/);
    expect(block).toMatch(/Quality proof: image/);
  });

  // ⚠️ Facts, not a conclusion. Format is a judgment call and the strategist makes
  // it; a "so test video next" line here would be a rule dressed up as data.
  it("does not tell the model what to pick", () => {
    const block = renderFormatCoverageBlock({
      tested: { image: 3 }, drafted: {}, angles: [], campaigns: 1, untriedFormats: ["video"],
    }, "Leo Bed");
    expect(block).not.toMatch(/you should|recommend|test video next|must/i);
  });

  it("returns empty when there is no product to talk about", () => {
    expect(renderFormatCoverageBlock(null, null)).toBe("");
  });
});

/**
 * ⚠️ TWO TRUE STATEMENTS ARGUING. With video generation off, this block still listed
 * video under "never tried in any form" — which reads as an opportunity and points at a
 * door that does not open. Live 2026-08-19 Blot took it up: "a video test needs more
 * conversion signal to read", in a turn whose voice rule forbids proposing one.
 */
describe("untried formats respect what can actually be built", () => {
  it("offers neither video nor carousel as untried while both are switched off", () => {
    const block = renderFormatCoverageBlock(
      { campaigns: 2, tested: { image: 2 }, drafted: {}, untriedFormats: ["video", "carousel"], angles: [] },
      "Blot",
    );
    // Carousel joined video here on 2026-09-09, for the identical reason and after
    // the identical failure: a format named as untried is a format Blot proposes.
    expect(block).not.toMatch(/Never tried in any form/);
    expect(block).not.toMatch(/Never tried in any form:.*video/);
  });

  // A video that already RAN is a fact about this product. Hiding it would make Blot
  // blind to its own history, which is a different failure from offering one.
  it("still reports a video that already ran", () => {
    const block = renderFormatCoverageBlock(
      { campaigns: 1, tested: { video: 1 }, drafted: {}, untriedFormats: [], angles: [] },
      "Blot",
    );
    expect(block).toMatch(/1 video/);
  });
});
