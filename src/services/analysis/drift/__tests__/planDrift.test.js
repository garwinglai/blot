/**
 * The behaviour worth protecting is the SECOND run saying nothing. A detect-only field
 * differs from the plan forever, so a naive comparison would write the same row every
 * morning until the change history is thirty identical lines.
 */
import { describe, it, expect } from "vitest";
import { detectDrift, lastObservedValue, recentDrift, DRIFT_ACTION } from "../planDrift";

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
    // The reason has to read in the same words as Ads Manager, or the owner cannot
    // match the entry to the dropdown they changed.
    expect(out[0].reason).toContain("Highest volume");
    expect(out[0].reason).toContain("Cost per result goal");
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

describe("detectDrift — targeting, the two switches that restart learning", () => {
  const PLAN = {
    campaigns: [{
      meta_campaign_id: "120c",
      ad_sets: [{ meta_adset_id: "as1", targeting: {}, advantage_audience: true }],
    }],
  };

  it("notices Advantage+ placements switched to manual, and says learning restarts", () => {
    const out = run(PLAN, [], {
      adSets: [{ id: "as1", name: "Broad", placements: { mode: "manual" }, audience: { mode: "advantage_plus" } }],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ field: "placement_mode", from: "advantage_plus", to: "manual" });
    expect(out[0].reason).toContain('ad set "Broad"');
    // Dating the learning restart is the explanatory half — it is why a cost cliff
    // with no other cause suddenly has one.
    expect(out[0].reason).toContain("restarts the ad set's learning phase");
  });

  it("notices Advantage+ audience turned off, in the owner's words", () => {
    const out = run(PLAN, [], {
      adSets: [{ id: "as1", name: "Broad", placements: { mode: "advantage_plus_automatic" }, audience: { mode: "manual" } }],
    });
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ field: "audience_mode", from: "advantage_plus", to: "manual" });
    expect(out[0].reason).toContain("was turned off in Ads Manager");
  });

  it("says nothing at all when Meta matches the plan", () => {
    // ⚠️ The case that decides whether this feature is usable. The plan spells these
    // three different ways and Meta a fourth, so an unnormalised comparison reports a
    // change here, every run, on a campaign nobody has touched.
    const shapes = [
      { meta_adset_id: "as1", targeting: {}, advantage_audience: true },
      { meta_adset_id: "as1", targeting: { advantage_audience: true } },
      { meta_adset_id: "as1", targeting: { targeting_automation: { advantage_audience: 1 } } },
    ];
    for (const adSet of shapes) {
      const out = run({ campaigns: [{ meta_campaign_id: "120c", ad_sets: [adSet] }] }, [], {
        adSets: [{ id: "as1", name: "Broad", placements: { mode: "advantage_plus_automatic" }, audience: { mode: "advantage_plus" } }],
      });
      expect(out).toEqual([]);
    }
  });

  it("stays quiet on a second run after reporting once", () => {
    const log = [drift("placement_mode", "as1", "manual")];
    const out = run(PLAN, log, {
      adSets: [{ id: "as1", name: "Broad", placements: { mode: "manual" }, audience: { mode: "advantage_plus" } }],
    });
    expect(out).toEqual([]);
  });

  it("does not report an audience the plan never expressed a view on", () => {
    const silent = { campaigns: [{ meta_campaign_id: "120c", ad_sets: [{ meta_adset_id: "as1", targeting: {} }] }] };
    const out = run(silent, [], {
      adSets: [{ id: "as1", name: "Broad", placements: { mode: "advantage_plus_automatic" }, audience: { mode: "manual" } }],
    });
    expect(out).toEqual([]);
  });

  it("reports both switches separately when both moved", () => {
    const out = run(PLAN, [], {
      adSets: [{ id: "as1", name: "Broad", placements: { mode: "manual" }, audience: { mode: "manual" } }],
    });
    expect(out.map((d) => d.field).sort()).toEqual(["audience_mode", "placement_mode"]);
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

describe("recentDrift — what the analysis actually reads", () => {
  const NOW = Date.parse("2026-09-21T12:00:00Z");
  const ago = (d) => new Date(NOW - d * 86400000).toISOString();

  const entry = (over) => ({
    action: DRIFT_ACTION, by: "meta", field: "bid_strategy", entity_type: "campaign",
    from: "LOWEST_COST_WITHOUT_CAP", to: "COST_CAP", timestamp: ago(3), ...over,
  });

  it("carries changes from PREVIOUS runs, not just today's", () => {
    // ⚠️ The run that detects a change is rarely the run where its effect shows. Pass
    // only today's findings and the analyzer hears the news on the one morning the
    // numbers cannot yet speak to it, and never again.
    const out = recentDrift([entry()], { now: NOW });
    expect(out).toHaveLength(1);
    expect(out[0].noticed_days_ago).toBe(3);
  });

  it("says what changed in the words Ads Manager uses", () => {
    const out = recentDrift([entry()], { now: NOW });
    expect(out[0]).toMatchObject({
      what: "Bid strategy", where: "the campaign",
      from: "Highest volume", to: "Cost per result goal",
    });
  });

  it("derives labels on read rather than trusting what was stored", () => {
    // Meta renamed these once already. A label frozen into an entry would keep saying
    // "Lowest cost" long after the owner's own screen stopped.
    const stale = entry({ from_label: "Lowest cost", to_label: "Cost cap" });
    expect(recentDrift([stale], { now: NOW })[0].from).toBe("Highest volume");
  });

  it("names the ad set a change landed on", () => {
    const out = recentDrift([entry({ entity_type: "adset", entity_name: "Broad" })], { now: NOW });
    expect(out[0].where).toBe('ad set "Broad"');
  });

  it("falls back to the id when the name was never recorded", () => {
    const out = recentDrift([entry({ entity_type: "adset", entity_id: "as1", entity_name: null })], { now: NOW });
    expect(out[0].where).toBe("ad set as1");
  });

  it("reads Advantage+ audience as on and off, not as an enum", () => {
    const out = recentDrift([entry({ field: "audience_mode", from: "advantage_plus", to: "manual" })], { now: NOW });
    expect(out[0]).toMatchObject({ what: "Advantage+ audience", from: "on", to: "off" });
  });

  it("drops anything older than the window, and anything undated", () => {
    const old = entry({ timestamp: ago(60) });
    const undated = entry({ timestamp: null });
    expect(recentDrift([old, undated], { now: NOW })).toEqual([]);
  });

  it("puts the most recent change first", () => {
    const out = recentDrift([entry({ timestamp: ago(10) }), entry({ timestamp: ago(1) })], { now: NOW });
    expect(out.map((d) => d.noticed_days_ago)).toEqual([1, 10]);
  });

  it("ignores entries that are not drift, and an absent log", () => {
    expect(recentDrift([{ action: "campaign_paused", by: "user", timestamp: ago(1) }], { now: NOW })).toEqual([]);
    expect(recentDrift(null, { now: NOW })).toEqual([]);
  });
});

/**
 * ⚠️ AGE IS WATCHED AND GEO IS NOT, AND THAT IS A DECISION RATHER THAN AN OVERSIGHT. The plan
 * stores country CODES ("US") while Meta answers with display NAMES ("United States"), so
 * comparing those as strings would report a change on every campaign, every morning, forever —
 * the exact failure the drift ledger exists to avoid. Age is numbers on both sides.
 */
describe("detectDrift — age band", () => {
  const planned = {
    campaigns: [{
      meta_campaign_id: "120c",
      ad_sets: [{ meta_adset_id: "as1", targeting: { age_min: 25, age_max: 55 } }],
    }],
  };
  const liveAdSets = (min, max) => [{ id: "as1", name: "Prospecting", ageRange: { min, max } }];

  it("notices the age band narrowing in Ads Manager, and says what it costs", () => {
    const [d] = run(planned, [], { adSets: liveAdSets(35, 45) });
    expect(d).toMatchObject({ field: "age_band", entityId: "as1", from: "25-55", to: "35-45" });
    expect(d.reason).toContain("Age on ad set \"Prospecting\" changed in Ads Manager from 25-55 to 35-45");
    // Said in terms of reach, because that is what actually moved.
    expect(d.reason).toContain("cost to reach them");
  });

  it("says nothing when the band still matches the plan", () => {
    expect(run(planned, [], { adSets: liveAdSets(25, 55) }).some((d) => d.field === "age_band")).toBe(false);
  });

  it("treats an unset age as 18 to 65 on both sides", () => {
    /**
     * ⚠️ OTHERWISE EVERY PLAN THAT NEVER NARROWED THE AGE DRIFTS THE MOMENT META ANSWERS. Meta
     * reports its own defaults, so "unset" has to mean the same number on both sides.
     */
    const open = { campaigns: [{ meta_campaign_id: "120c", ad_sets: [{ meta_adset_id: "as1", targeting: {} }] }] };
    expect(run(open, [], { adSets: liveAdSets(18, 65) }).some((d) => d.field === "age_band")).toBe(false);
  });

  it("reports against the last value Blot saw, not the original plan", () => {
    // The ledger rule: a field that never converges differs from the plan forever, so the
    // baseline is what was last recorded.
    const log = [drift("age_band", "as1", "35-45")];
    const [d] = run(planned, log, { adSets: liveAdSets(30, 50) }).filter((x) => x.field === "age_band");
    expect(d).toMatchObject({ from: "35-45", to: "30-50" });
  });

  it("says nothing about an ad set the plan does not know", () => {
    // An ad set created in Ads Manager has no planned band, so there is no "before" it moved
    // from. The first read of an imported campaign is not a change.
    expect(run(planned, [], { adSets: [{ id: "unknown", ageRange: { min: 30, max: 40 } }] })
      .some((d) => d.field === "age_band")).toBe(false);
  });
});
