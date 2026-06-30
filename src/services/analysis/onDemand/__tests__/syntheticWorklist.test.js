import { describe, it, expect } from "vitest";
import { gatherFacts } from "../gatherFacts";
import { buildSyntheticFresh, syntheticContext } from "../__fixtures__/syntheticCampaign";

// The synthetic specimen exists to validate the per-ad worklist DATA deterministically
// (the LLM read is judged separately, live). These assertions lock in the signal each
// ad is supposed to carry, so the fixture can't silently drift into meaningless noise.
const facts = gatherFacts(buildSyntheticFresh(), syntheticContext());
const adByName = (n) => facts.ads.find((a) => a.name === n);

describe("synthetic worklist fact sheet", () => {
  it("produces the full ecom funnel and a profit verdict (margin known)", () => {
    expect(facts.status).not.toBe("no_data");
    expect(facts.objective_profile.key).toBe("sales");
    expect(facts.economics.margin_known).toBe(true);
    expect(facts.economics.profitable).not.toBeNull();
  });

  it("grades every ad's own funnel", () => {
    expect(facts.ads.length).toBe(5);
    for (const ad of facts.ads) expect(ad.funnel_graded?.stages?.length).toBeGreaterThan(0);
  });

  it("flags the WINNER's click rate above benchmark", () => {
    const win = adByName("UGC Unboxing").funnel_graded.stages.find((s) => s.key === "clicks");
    expect(win.benchmark.position).toBe("above");
  });

  it("localizes the LEAK ad's bottleneck to the add-to-cart step", () => {
    const leak = adByName("Studio Hero Shot");
    // Good click rate, but the add-to-cart step is the weak one (landing/offer leak).
    expect(leak.funnel_graded.stages.find((s) => s.key === "clicks").benchmark.position).toBe("above");
    expect(leak.funnel_graded.weak_stage).toBe("add_to_carts");
  });

  it("flags the WEAK-HOOK ad's click rate below benchmark", () => {
    const hook = adByName("Founder Story").funnel_graded.stages.find((s) => s.key === "clicks");
    expect(hook.benchmark.position).toBe("below");
  });

  it("marks the THIN ad's deep stages as too few to judge", () => {
    const thin = adByName("Flash Sale 20% Off");
    expect(thin.significance.conversions_sufficient).toBe(false);
    // Its add-to-cart step has too little inflow to grade — no false leak.
    const atc = thin.funnel_graded.stages.find((s) => s.key === "add_to_carts");
    expect(atc.enough_volume).toBe(false);
    expect(atc.benchmark?.position ?? null).toBeNull();
  });

  it("carries the day-over-day and week-over-week funnel trend (28 days → weekly shows)", () => {
    expect(facts.funnel_over_time?.daily?.length).toBeGreaterThan(0);
    expect(facts.funnel_over_time?.weekly).not.toBeNull();
  });
});
