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
