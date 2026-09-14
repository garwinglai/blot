import { describe, it, expect } from "vitest";
import { auditCampaignFlow } from "../auditCampaignFlow";

const ad = (over = {}) => ({ angle: "a", angle_strategy: "cost_value", buyer_reason: "b", awareness: "solution_aware", hook: "h", primary_text: "agreed text", headline: "hl", creative_source: "generate", asset_id: null, from_owner: false, ...over });
const strategy = { objective: "SALES", daily_budget_cents: 30000, duration_days: 14, ads: [ad(), ad({ creative_source: "owner_asset", asset_id: "a1" })], findings: [{ claim: "x", source: "product" }], geo: { scope: "national", cities: [], states: [], countries: [] }, offer: null };
const metadata = (over = {}) => ({
  active_product_id: "p1",
  campaign_research: { product_id: "p1", gaps: [], blind_to: [], sections: { product: { found: true }, creatives: { shared: [{ asset_id: "a1", kind: "finished_ad" }] } } },
  campaign_strategy: { version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy, math: {} }], agreed_at: "t", agreed_version: 1, agreed_owner_said: "Go" },
  approved_ad_scenes: { scenes: [{ ad_index: 0, approved_at: "t", scene: "s" }] },
  ...over,
});

describe("auditCampaignFlow", () => {
  it("passes a campaign built exactly as agreed", () => {
    const { summary } = auditCampaignFlow({
      metadata: metadata(), userMessages: ["Go"],
      planData: { objective: "OUTCOME_SALES", daily_budget_cents: 30000, schedule: { duration_days: 14 }, test_structure: { ad_count: 2 } },
      creatives: [{ ad_index: 0, copy: { primary_texts: [{ text: "agreed text" }] } }],
    });
    expect(summary).toMatchObject({ passed: summary.total, critical_failures: 0 });
  });

  it("fails an agreement the owner never typed and a build that drifted", () => {
    const { findings } = auditCampaignFlow({
      metadata: metadata(), userMessages: ["what about ad 2?"],
      planData: { objective: "OUTCOME_SALES", daily_budget_cents: 20000, schedule: { duration_days: 14 }, test_structure: { ad_count: 2 } },
      creatives: [{ ad_index: 0, copy: { primary_texts: [{ text: "rewritten" }] } }],
    });
    const failed = findings.filter((f) => !f.passed).map((f) => f.name);
    expect(failed).toEqual(["strategy agreed by the owner", "built what was agreed", "agreed copy shipped"]);
  });

  it("fails a leads plan with nothing to judge a lead against, and a build reported as live", () => {
    const leads = { ...strategy, objective: "LEADS", close_rate_pct: null, lead_value_cents: null };
    const meta = metadata({ campaign_strategy: { ...metadata().campaign_strategy, versions: [{ n: 1, strategy: leads, math: {} }] } });
    const { findings } = auditCampaignFlow({
      metadata: meta, userMessages: ["Go"],
      blotMessages: ["Campaign is live. Every shot is generated, and the $50/day campaign is now running."],
    });
    const failed = findings.filter((f) => !f.passed).map((f) => f.name);
    expect(failed).toEqual(["leads judged against what a lead is worth", "never claims the campaign is live"]);
  });
});
