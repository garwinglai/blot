import { describe, it, expect } from "vitest";
import { createGenerateCreativeTool } from "../tools/generateCreative";

// Minimal supabase mock: campaign_plans select…maybeSingle (verifyPlan) and
// creative_cohort_drafts select…maybeSingle (loadDraft).
function buildSupabaseMock({ plan, creatives = [] }) {
  return {
    from(table) {
      const chain = {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => {
          if (table === "campaign_plans") return { data: plan, error: null };
          if (table === "creative_cohort_drafts") return { data: { creatives, locked_state: {} }, error: null };
          return { data: null, error: null };
        },
      };
      return chain;
    },
  };
}

const PLAN_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const plan = { id: PLAN_ID, user_id: USER_ID, status: "approved", plan_data: { product: {} } };

const angle = { label: "Saves money", angle_strategy: "cost_value", buyer_reason: "x" };
// Seed images are resolved server-side now — the tool no longer takes URLs.
const args = { angle };

describe("generate_creative — angle-lock gate", () => {
  it("refuses to generate when no boxes are seeded (angles not locked)", async () => {
    const supabase = buildSupabaseMock({ plan, creatives: [] });
    const tool = createGenerateCreativeTool({
      supabase, userId: USER_ID, creativePhasePlanId: PLAN_ID,
      creativeSeedImages: [{ url: "https://example.com/p.jpg", productId: null }],
    });
    const res = JSON.parse(await tool.execute(args));
    expect(res.error).toBe("angles_not_locked");
    expect(res.suggestion).toMatch(/lock_creative_angles/);
  });

  // The happy path (boxes seeded → gate passes → real image generation) is left
  // to integration/dogfood: invoking it here would drive the live Fal pipeline.
  // The refuse case above is the load-bearing guarantee — generation can't run
  // before angles are locked.
});

// ⚠️ ONE WAY TO BUILD AN AD THE AD WRITER WROTE (2026-10-05): it builds in the editor, never as a
// chat card waiting on "Use this creative".
describe("generate_creative — ads the ad writer wrote", () => {
  const v2 = { label: "Saves money", hook: "Half the cost", design: { picture: "A receipt", render: "designed", format: "f" } };
  const run = async (creatives, ad_index) => {
    const supabase = buildSupabaseMock({ plan, creatives });
    const tool = createGenerateCreativeTool({ supabase, userId: USER_ID, creativePhasePlanId: PLAN_ID });
    return JSON.parse(await tool.execute({ angle, ad_index }));
  };

  it("sends an open one to the editor build, and a built one to Regenerate", async () => {
    const open = await run([{ ad_index: 0, angle: v2 }], 0);
    expect(open.error).toBe("build_in_the_editor");
    expect(open.suggestion).toMatch(/generate_remaining_creatives/);
    const built = await run([{ ad_index: 0, angle: v2, asset_id: "a1", cta: "SHOP_NOW", landing_url: "https://x.co", copy: { primary_texts: [{ text: "p" }], headlines: [{ text: "h" }] } }], 0);
    expect(built.error).toBe("build_in_the_editor");
    expect(built.suggestion).toMatch(/propose_ad_regeneration/);
  });

  it("sends an ad with no idea yet to the quick question", async () => {
    const res = await run([{ ad_index: 0, angle: null }], 0);
    expect(res.error).toBe("angle_not_agreed_for_this_ad");
    expect(res.suggestion).toMatch(/ask_redraw_options/);
  });
});
