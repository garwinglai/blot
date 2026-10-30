/**
 * Owner's call 2026-10-29: the guard drops only moves that cannot run. The five judgment checks
 * it used to enforce by deleting a move now reach the owner as cautions on the card.
 */
import { describe, it, expect } from "vitest";
import { guardRecommendations } from "../guard";
import { attachResultOdds } from "../resultOdds";

const facts = (over = {}) => ({
  status: "ok",
  campaign_state: "active",
  economics: { revenue: false, result_cost_cents: 800, results: 40 },
  ad_sets: [{ ref: "adset:0", id: "AS_1", isLearning: false, conversions: 40, spend: 32000, impressions: 20000 }],
  ads: [{ ref: "ad:0", id: "AD_1", adset_ref: "adset:0", impressions: 2000, conversions: 0, spend: 4000 }],
  ...over,
});
const pauseAd = { action_type: "kill_ad", target_ref: "ad:0", why: "0 leads on $40", title: "Pause it" };

describe("guard — judgment reaches the owner, it is not deleted", () => {
  it("keeps a pause on a lead campaign with no break-even, with the odds on the card", () => {
    const f = facts();
    attachResultOdds([...f.ad_sets, ...f.ads], f.economics);
    const { actions, drops } = guardRecommendations([pauseAd], f, "C");
    expect(drops).toEqual([]);
    expect(actions).toHaveLength(1);
    const [c] = actions[0].signalData.cautions;
    // $40 at this campaign's $8 average usually buys 5 leads; 0 happens under 1% of the time.
    expect(c).toMatchObject({ kind: "few_results", results: 0, basis: "campaign_average", expected_results: 5 });
    expect(c.chance_this_few_pct).toBeLessThan(1);
  });

  it("keeps a pause on an ad set Meta is still learning on, and says so", () => {
    const f = facts();
    f.ad_sets[0].isLearning = true;
    const { actions } = guardRecommendations([{ action_type: "kill_adset", target_ref: "adset:0", why: "x" }], f, "C");
    expect(actions[0].signalData.cautions.map((c) => c.kind)).toEqual(["learning"]);
  });

  it("keeps a raise with profit unconfirmed, and says so", () => {
    const f = facts({ economics: { revenue: true, profitable: null } });
    const { actions } = guardRecommendations([{ action_type: "scale_budget", target_ref: null, why: "x" }], f, "C");
    expect(actions[0].signalData.cautions).toEqual([{ kind: "profit_unconfirmed" }]);
  });

  it("puts no cautions on a move with nothing to flag", () => {
    const { actions } = guardRecommendations([{ action_type: "scale_budget", target_ref: null, why: "x" }], facts(), "C");
    expect(actions[0].signalData).not.toHaveProperty("cautions");
  });

  it("records every move it drops, with the rule", () => {
    const { actions, drops } = guardRecommendations([
      { action_type: "make_it_viral", why: "x" },
      { action_type: "kill_ad", target_ref: "ad:9", why: "x" },
      { action_type: "kill_ad", target_ref: "adset:0", why: "x" },
      { ...pauseAd }, { ...pauseAd },
    ], facts(), "C");
    expect(actions).toHaveLength(1);
    expect(drops.map((d) => d.rule)).toEqual(["unknown_action", "unknown_target", "wrong_target", "duplicate"]);
    expect(drops[0]).toMatchObject({ action_type: "make_it_viral", why: "x" });
  });
});
