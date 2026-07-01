import { describe, it, expect } from "vitest";
import { createProposeCampaignStartTool } from "../proposeCampaignStart";

const run = async (args) => JSON.parse(await createProposeCampaignStartTool().execute(args));

describe("createProposeCampaignStartTool", () => {
  it("captures an explicit objective + goal into plan_intent_detected", async () => {
    const out = await run({
      product_id: "11111111-1111-1111-1111-111111111111",
      product_name: "Ellie Pad",
      objective: "OUTCOME_TRAFFIC",
      goal: "get more people reading our blog",
    });
    expect(out.plan_intent_detected.objective_preference).toBe("OUTCOME_TRAFFIC");
    expect(out.plan_intent_detected.campaign_goal).toBe("get more people reading our blog");
    expect(out.plan_intent_detected.product_context.mentions.products[0].id).toBe(
      "11111111-1111-1111-1111-111111111111",
    );
  });

  it("omits objective/goal when the user named neither (strategist infers)", async () => {
    const out = await run({ product_id: "11111111-1111-1111-1111-111111111111", product_name: "Ellie Pad" });
    expect(out.plan_intent_detected).not.toHaveProperty("objective_preference");
    expect(out.plan_intent_detected).not.toHaveProperty("campaign_goal");
  });

  it("still rejects an invented (non-UUID) product_id", async () => {
    const out = await run({ product_id: "ellie-pad", objective: "OUTCOME_SALES" });
    expect(out.error).toMatch(/invalid_product_id/);
  });
});
