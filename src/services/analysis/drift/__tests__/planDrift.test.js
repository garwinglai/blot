/**
 * The behaviour worth protecting is the SECOND run saying nothing. A detect-only field
 * differs from the plan forever, so a naive comparison would write the same row every
 * morning until the change history is thirty identical lines.
 */
import { describe, it, expect } from "vitest";
import { detectDrift, lastObservedValue, DRIFT_ACTION } from "../planDrift";

const CBO_PLAN = {
  campaign: { bid_strategy: "LOWEST_COST_WITHOUT_CAP" },
  campaigns: [{ meta_campaign_id: "120c", ad_sets: [] }],
};

const drift = (field, entityId, to) => ({ action: DRIFT_ACTION, field, entity_id: entityId, to });

function run(planData, auditLog, { campaign = null, adSets = null } = {}) {
  return detectDrift({
    planData,
    auditLog,
    metaCampaignId: "120c",
    campaignDetail: campaign,
    adSetSummaries: adSets,
  });
}

describe("lastObservedValue", () => {
  it("reads the newest entry for that field, not the first", () => {
    const log = [drift("bid_strategy", "120c", "COST_CAP"), drift("bid_strategy", "120c", "LOWEST_COST_WITH_BID_CAP")];
    expect(lastObservedValue(log, "bid_strategy", "120c")).toBe("LOWEST_COST_WITH_BID_CAP");
  });

  it("keeps two ad sets' entries apart", () => {
    // Six ad sets share a field name, so the entity has to be part of the key.
    const log = [drift("bid_strategy", "as1", "COST_CAP"), drift("bid_strategy", "as2", "LOWEST_COST_WITH_BID_CAP")];
    expect(lastObservedValue(log, "bid_strategy", "as1")).toBe("COST_CAP");
    expect(lastObservedValue(log, "bid_strategy", "as2")).toBe("LOWEST_COST_WITH_BID_CAP");
  });

  it("ignores entries that are not drift, and an empty or absent log", () => {
    expect(lastObservedValue([{ action: "campaign_paused", by: "user" }], "bid_strategy", "120c")).toBeNull();
    expect(lastObservedValue([], "bid_strategy", "120c")).toBeNull();
    expect(lastObservedValue(null, "bid_strategy", "120c")).toBeNull();
  });
});

describe("detectDrift — the four runs", () => {
  it("1. records a bid strategy changed in Ads Manager", () => {
    const out = run(CBO_PLAN, [], { campaign: { bidStrategy: "COST_CAP" } });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      field: "bid_strategy", entityType: "campaign", entityId: "120c",
      from: "LOWEST_COST_WITHOUT_CAP", to: "COST_CAP",
    });
    expect(out[0].reason).toContain("Lowest cost (no cap)");
    expect(out[0].reason).toContain("Cost cap");
  });

  it("2. says nothing on the next run, though the plan still differs", () => {
    // ⚠️ THE WHOLE POINT. The plan is not updated for this field by design, so without
    // the ledger this run would report the same change again, and so would every run
    // after it.
    const log = [drift("bid_strategy", "120c", "COST_CAP")];
    expect(run(CBO_PLAN, log, { campaign: { bidStrategy: "COST_CAP" } })).toEqual([]);
  });

  it("3. records it again when it moves a second time, from what was last seen", () => {
    const log = [drift("bid_strategy", "120c", "COST_CAP")];
    const out = run(CBO_PLAN, log, { campaign: { bidStrategy: "LOWEST_COST_WITH_BID_CAP" } });
    // `from` is the last observed value, not the original plan. "Changed from Cost cap"
    // is the truth; "changed from Lowest cost" would describe a move that never happened.
    expect(out[0]).toMatchObject({ from: "COST_CAP", to: "LOWEST_COST_WITH_BID_CAP" });
  });

  it("4. records the owner putting it back", () => {
    const log = [drift("bid_strategy", "120c", "COST_CAP")];
    const out = run(CBO_PLAN, log, { campaign: { bidStrategy: "LOWEST_COST_WITHOUT_CAP" } });
    expect(out[0]).toMatchObject({ from: "COST_CAP", to: "LOWEST_COST_WITHOUT_CAP" });
  });
});

describe("detectDrift — what must never fire", () => {
  it("stays quiet when Meta agrees with the plan", () => {
    expect(run(CBO_PLAN, [], { campaign: { bidStrategy: "LOWEST_COST_WITHOUT_CAP" } })).toEqual([]);
  });

  it("does not read an absent live value as a change to nothing", () => {
    // ⚠️ Meta reports NO campaign-level bid strategy on an ABO campaign, because it
    // lives on the ad sets. Reading that as a change would cry wolf on every ABO run.
    expect(run(CBO_PLAN, [], { campaign: { bidStrategy: null } })).toEqual([]);
    expect(run(CBO_PLAN, [], { campaign: null })).toEqual([]);
  });

  it("does not report a campaign that planned nothing", () => {
    // An imported campaign has no intended value, so its first reading is not a change.
    const out = run({ campaigns: [{ meta_campaign_id: "120c" }] }, [], { campaign: { bidStrategy: "COST_CAP" } });
    expect(out).toEqual([]);
  });

  it("does nothing without a plan at all", () => {
    expect(detectDrift({ planData: null, auditLog: [], metaCampaignId: "120c", campaignDetail: { bidStrategy: "COST_CAP" } })).toEqual([]);
  });
});

describe("detectDrift — ABO, where the strategy lives on the ad set", () => {
  const ABO_PLAN = {
    campaigns: [{
      meta_campaign_id: "120c",
      ad_sets: [
        { meta_adset_id: "as1", bid_strategy: "LOWEST_COST_WITHOUT_CAP" },
        { meta_adset_id: "as2", bid_strategy: "LOWEST_COST_WITHOUT_CAP" },
      ],
    }],
  };

  it("reports the one ad set that moved and not its neighbour", () => {
    const out = run(ABO_PLAN, [], {
      campaign: { bidStrategy: null }, // ABO: nothing at campaign level
      adSets: [
        { id: "as1", name: "Broad", bidStrategy: "COST_CAP" },
        { id: "as2", name: "Lookalike", bidStrategy: "LOWEST_COST_WITHOUT_CAP" },
      ],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ entityType: "adset", entityId: "as1", to: "COST_CAP" });
    // The row has to name the ad set, or a six-ad-set plan shows six identical lines.
    expect(out[0].reason).toContain('ad set "Broad"');
  });

  it("silences a second run per ad set independently", () => {
    const log = [drift("bid_strategy", "as1", "COST_CAP")];
    const out = run(ABO_PLAN, log, {
      adSets: [
        { id: "as1", name: "Broad", bidStrategy: "COST_CAP" },
        { id: "as2", name: "Lookalike", bidStrategy: "COST_CAP" },
      ],
    });
    expect(out).toHaveLength(1);
    expect(out[0].entityId).toBe("as2");
  });
});
