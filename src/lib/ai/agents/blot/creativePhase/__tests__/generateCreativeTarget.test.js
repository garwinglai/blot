/**
 * generate_creative — WHICH box a build lands in.
 *
 * The bug this pins: the user pressed "Ask Blot to build it" on Ad 3, Blot
 * talked about Ad 1, generated Ad 1's angle, and the card that came back said
 * "Use creative for Ad 3" (the image path binds to the focused box). Reply and
 * button disagreed on screen. The target now resolves from the focused EMPTY
 * box when the model omits ad_index, and the box's own locked angle wins over
 * an angle belonging to a different ad.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../generation/generateOneCreative", () => ({
  generateOneCreative: vi.fn(async ({ angle, adIndex }) => ({
    imageResult: { ok: true, url: "https://example.com/out.png", width: 1080, height: 1080 },
    generatedCopy: { primary_text: "p", headline: "h", description: "d", cta: "SHOP_NOW" },
    instruction: `built ${angle?.label} for ${adIndex}`,
    error: null,
  })),
}));

vi.mock("../../imageTools/emitGeneratedImage", () => ({
  emitGeneratedImage: vi.fn(async ({ sourceUrl, creativeContext }) => ({
    url: sourceUrl,
    creative_context: creativeContext,
  })),
}));

vi.mock("../../imageTools/imageProgress", () => ({
  startImageProgress: () => ({ advance() {}, next() {}, append: () => 0, finish() {}, clear() {} }),
  CHECK_STEP: "Checking it over",
  REDRAW_STEP: "Drawing it again",
  clearImageProgress: () => {},
}));

import { createGenerateCreativeTool } from "../tools/generateCreative";
import { generateOneCreative } from "../generation/generateOneCreative";

const PLAN_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const plan = { id: PLAN_ID, user_id: USER_ID, status: "approved", plan_data: { product: {} } };

const AUTOMATION = { label: "Automation", angle_strategy: "time_saving", buyer_reason: "runs itself" };
const CHALLENGE = { label: "6-Month Challenge", angle_strategy: "risk_reversal", buyer_reason: "earn it back", hook: "Earn it back or we refund" };

// Ad 1 is built, Ads 2 and 3 are empty — so "the first open box" is Ad 2, and
// nothing but the focused index can land the build on Ad 3.
function creativesFixture() {
  return [
    { ad_index: 0, angle: AUTOMATION, asset_id: "a1", copy: { headlines: [{ text: "x" }] }, cta: "SHOP_NOW", landing_url: "https://x.com" },
    { ad_index: 1, angle: { label: "Pain", angle_strategy: "pain", buyer_reason: "ads stall" } },
    { ad_index: 2, angle: CHALLENGE },
  ];
}

function buildSupabaseMock({ creatives }) {
  return {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => {
          if (table === "campaign_plans") return { data: plan, error: null };
          if (table === "creative_cohort_drafts") return { data: { creatives, locked_state: {} }, error: null };
          return { data: null, error: null };
        },
      };
    },
  };
}

function makeTool(overrides = {}) {
  return createGenerateCreativeTool({
    supabase: buildSupabaseMock({ creatives: creativesFixture() }),
    userId: USER_ID,
    creativePhasePlanId: PLAN_ID,
    creativeSeedImages: [{ url: "https://example.com/p.jpg", productId: null }],
    ...overrides,
  });
}

beforeEach(() => {
  generateOneCreative.mockClear();
});

describe("generate_creative — target box", () => {
  it("builds the ad the user has open when the model omits ad_index", async () => {
    const tool = makeTool({ activeAdIndex: 2 });
    const res = JSON.parse(await tool.execute({ angle: CHALLENGE }));

    expect(res.built_for.ad_index).toBe(2);
    expect(res.built_for.ad_number).toBe(3);
    expect(generateOneCreative.mock.calls[0][0].adIndex).toBe(2);
    expect(res.generated_images[0].creative_context.ad_index).toBe(2);
  });

  it("builds the open ad with ITS angle, not the one the model retyped", async () => {
    const tool = makeTool({ activeAdIndex: 2 });
    // The exact failure: Ad 3 is open, Blot reaches for Ad 1's angle.
    const res = JSON.parse(await tool.execute({ angle: AUTOMATION }));

    expect(res.built_for.ad_index).toBe(2);
    expect(res.built_for.angle_label).toBe("6-Month Challenge");
    expect(res.built_for.note).toMatch(/Ad 3 is locked/);
    expect(generateOneCreative.mock.calls[0][0].angle.label).toBe("6-Month Challenge");
    // The box's hook survives — that's the line the user approved.
    expect(generateOneCreative.mock.calls[0][0].angle.hook).toBe("Earn it back or we refund");
  });

  it("still lets an explicit ad_index win over the open ad", async () => {
    const tool = makeTool({ activeAdIndex: 2 });
    const res = JSON.parse(await tool.execute({ angle: { label: "Pain" }, ad_index: 1 }));

    expect(res.built_for.ad_index).toBe(1);
    expect(res.built_for.ad_number).toBe(2);
  });

  it("ignores a focused ad that's already built and falls back to an open box", async () => {
    // Ad 1 is complete. Focusing it is the user READING an ad, not ordering one,
    // so a build must not overwrite it.
    const tool = makeTool({ activeAdIndex: 0 });
    const res = JSON.parse(await tool.execute({ angle: { label: "Pain" } }));

    expect(res.built_for.ad_index).toBe(1);
  });

  it("merges the model's fields when the angle matches the box", async () => {
    const tool = makeTool({ activeAdIndex: 2 });
    await tool.execute({ angle: { label: "6-Month Challenge", headline_strategy: "question" } });

    const passed = generateOneCreative.mock.calls[0][0].angle;
    expect(passed.headline_strategy).toBe("question");
    expect(passed.angle_strategy).toBe("risk_reversal");
    expect(passed.hook).toBe("Earn it back or we refund");
  });
});
