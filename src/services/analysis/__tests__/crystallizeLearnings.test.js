import { describe, it, expect, vi, beforeEach } from "vitest";

const writeSpy = vi.fn(() => Promise.resolve());
vi.mock("../writeProductLearnings", async (importOriginal) => ({
  ...(await importOriginal()),
  writeProductLearnings: (client, args) => writeSpy(client, args),
}));

import { isCampaignEnded, pickTrigger, maybeCrystallizeLearnings, deriveLiveOverrides, resolvePlanForCampaign } from "../crystallizeLearnings";

const liveFresh = { campaignDetail: { effectiveStatus: "ACTIVE" }, last7Days: { impressions: 5000 }, today: { impressions: 200 } };
const pausedFresh = { campaignDetail: { effectiveStatus: "PAUSED" }, last7Days: { impressions: 0 } };
const dormantFresh = { campaignDetail: { effectiveStatus: "ACTIVE" }, last7Days: { impressions: 0 }, today: { impressions: 0 } };

function fakeAdmin(plan) {
  const builder = {
    select: () => builder,
    eq: () => builder,
    order: () => builder,
    limit: () => builder,
    maybeSingle: () => Promise.resolve({ data: plan }),
  };
  return { from: () => builder };
}

const endedPlan = { id: "p1", campaign_id: "camp_1", plan_data: { game_plan: { launch_date: "2026-01-01", duration_days: 14 } } };

// Blot-built plan: linked via campaign_entity_id, campaign_id column left NULL.
// The direct campaign_id lookup misses; resolution must fall back to the entity.
function fakeAdminEntityLinked(plan, campId = "entity_1") {
  return {
    from: (table) => {
      const eqs = {};
      const builder = {
        select: () => builder,
        eq: (c, v) => { eqs[c] = v; return builder; },
        order: () => builder,
        limit: () => builder,
        maybeSingle: () => {
          if (table === "campaign_plans" && "campaign_id" in eqs) return Promise.resolve({ data: null }); // no direct match
          if (table === "campaigns") return Promise.resolve({ data: { id: campId } });
          if (table === "campaign_plans" && "campaign_entity_id" in eqs) return Promise.resolve({ data: plan });
          return Promise.resolve({ data: null });
        },
      };
      return builder;
    },
  };
}

describe("isCampaignEnded", () => {
  it("live + delivering → false", () => expect(isCampaignEnded(liveFresh)).toBe(false));
  it("non-ACTIVE status → true", () => expect(isCampaignEnded(pausedFresh)).toBe(true));
  it("ACTIVE but no recent delivery → true", () => expect(isCampaignEnded(dormantFresh)).toBe(true));
});

describe("pickTrigger", () => {
  it("past planned end → wrap_up", () => {
    expect(pickTrigger(endedPlan, Date.parse("2026-02-01"))).toBe("wrap_up");
  });
  it("before planned end → early_pause", () => {
    const plan = { plan_data: { game_plan: { launch_date: "2026-01-01", duration_days: 60 } } };
    expect(pickTrigger(plan, Date.parse("2026-01-20"))).toBe("early_pause");
  });
  it("no launch/duration → early_pause", () => {
    expect(pickTrigger({ plan_data: {} })).toBe("early_pause");
  });
  // A campaign built outside Blot had no planned flight, so ending it is not stopping early.
  it("outside campaign with no end date on Meta → wrap_up", () => {
    const plan = { plan_data: { source: "meta_inferred", schedule: { start_date: "2026-01-01", end_date: null, duration_days: null } } };
    expect(pickTrigger(plan, Date.parse("2026-01-05"))).toBe("wrap_up");
  });
  it("outside campaign judged against the end date the owner set on Meta", () => {
    const plan = { plan_data: { source: "meta_inferred", schedule: { start_date: "2026-01-01", duration_days: 30 } } };
    expect(pickTrigger(plan, Date.parse("2026-01-10"))).toBe("early_pause");
    expect(pickTrigger(plan, Date.parse("2026-02-05"))).toBe("wrap_up");
  });
});

describe("deriveLiveOverrides", () => {
  const fresh = {
    campaignDetail: {
      dailyBudget: 5000,
      objective: "OUTCOME_LEADS",
      optimization: { goal: "Leads" },
    },
    adSetSummaries: [
      { learningStatus: "SUCCESS", optimization: { goal: "Leads" } },
      { learningStatus: "LEARNING_LIMITED", optimization: { goal: "Leads" } },
    ],
    // 10-day delivery span (inclusive) — duration comes from the data window, not age.
    dailyRaw: [
      { dateStart: "2025-09-01" }, { dateStart: "2025-09-05" }, { dateStart: "2025-09-10" },
    ],
  };

  it("fills the config vector from the live campaign", () => {
    const ov = deriveLiveOverrides(fresh);
    expect(ov.daily_budget_cents).toBe(5000);
    expect(ov.objective).toBe("OUTCOME_LEADS");
    expect(ov.optimization_event).toBe("Leads"); // goal fallback (no custom_event_type)
    expect(ov.ad_set_count).toBe(2);
    expect(ov.duration_days).toBe(10); // Sep 1 → Sep 10 inclusive
  });

  it("rolls up learning status worst-case (LEARNING > LIMITED > first)", () => {
    expect(deriveLiveOverrides(fresh).learning_status).toBe("LEARNING_LIMITED");
    const learning = { ...fresh, adSetSummaries: [{ learningStatus: "SUCCESS" }, { learningStatus: "LEARNING" }] };
    expect(deriveLiveOverrides(learning).learning_status).toBe("LEARNING");
    const done = { ...fresh, adSetSummaries: [{ learningStatus: "SUCCESS" }] };
    expect(deriveLiveOverrides(done).learning_status).toBe("SUCCESS");
  });

  it("falls back to campaign-level optimization event when ad sets lack one", () => {
    const f = { campaignDetail: { optimization: { conversion_event: "Purchase" } }, adSetSummaries: [{ learningStatus: "SUCCESS" }] };
    expect(deriveLiveOverrides(f).optimization_event).toBe("Purchase");
  });

  it("returns all-null for empty fresh", () => {
    const ov = deriveLiveOverrides({});
    expect(ov).toEqual({
      daily_budget_cents: null, duration_days: null, objective: null,
      optimization_event: null, ad_set_count: null, learning_status: null,
    });
  });
});

const ENTITY = "bd5153b5-bc80-4fad-864b-5d60a4db8717";

/**
 * A supabase stand-in keyed on the filters a lookup used: `rows` maps
 * "table.field=value" to the row it finds. Inserts are recorded, so a test can
 * prove nothing was created.
 */
function fakeAdminRows(rows, captures = {}) {
  return {
    from: (table) => {
      const eqs = {};
      const b = {
        select: () => b, order: () => b, limit: () => b,
        eq: (c, v) => { eqs[c] = v; return b; },
        maybeSingle: () => {
          const key = Object.entries(eqs).filter(([c]) => c !== "user_id").map(([c, v]) => `${table}.${c}=${v}`).join("&");
          return Promise.resolve({ data: rows[key] ?? null, error: null });
        },
        insert: (payload) => { captures.insert = payload; return { select: () => ({ single: () => Promise.resolve({ data: null }) }) }; },
      };
      return b;
    },
  };
}

describe("resolvePlanForCampaign", () => {
  it("reads the plan the analysis reads: by the campaign entity, with the meta id attached", async () => {
    const plan = { id: "p3", campaign_entity_id: ENTITY, plan_data: {} }; // campaign_id never stored
    const admin = fakeAdminRows({
      [`campaigns.meta_campaign_id=meta_z`]: { id: ENTITY },
      [`campaign_plans.campaign_entity_id=${ENTITY}`]: plan,
    });
    const found = await resolvePlanForCampaign(admin, "u1", "meta_z");
    expect(found.id).toBe("p3");
    expect(found.campaign_id).toBe("meta_z"); // for the ledger read
  });

  // Older plan: stored the meta id but never the entity link, so product resolution
  // would be orphaned unless the link is attached.
  it("falls back to the meta id and attaches the entity link in memory", async () => {
    const oldPlan = { id: "old1", campaign_id: "meta_z", plan_data: {} };
    const admin = fakeAdminRows({
      [`campaigns.meta_campaign_id=meta_z`]: { id: ENTITY },
      [`campaign_plans.campaign_id=meta_z`]: oldPlan,
    });
    const found = await resolvePlanForCampaign(admin, "u1", "meta_z");
    expect(found.id).toBe("old1");
    expect(found.campaign_entity_id).toBe(ENTITY);
  });
});

describe("maybeCrystallizeLearnings", () => {
  beforeEach(() => {
    writeSpy.mockClear();
  });

  it("no-ops on a live campaign whose read isn't significant yet", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "camp_1", fresh: liveFresh });
    expect(ok).toBe(false);
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it("writes a PROVISIONAL learning on a live campaign once the read is significant", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "camp_1", fresh: liveFresh, significant: true });
    expect(ok).toBe(true);
    const [, args] = writeSpy.mock.calls[0];
    // strategy_decision → writeProductLearnings records blot_assessment "in_progress".
    expect(args).toMatchObject({ userId: "u1", plan: endedPlan, trigger: "strategy_decision" });
  });

  it("resolves the plan via campaign_entity_id when campaign_id is null, backfilling the meta id", async () => {
    // The bug this covers: Blot-built plans store campaign_id NULL, so the direct
    // meta-id lookup found nothing and crystallization silently never fired.
    const entityPlan = { id: "p2", plan_data: { game_plan: { launch_date: "2026-01-01", duration_days: 14 } } };
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdminEntityLinked(entityPlan), userId: "u1", metaCampaignId: "meta_9", fresh: pausedFresh });
    expect(ok).toBe(true);
    const [, args] = writeSpy.mock.calls[0];
    expect(args.plan.id).toBe("p2");
    expect(args.plan.campaign_id).toBe("meta_9"); // backfilled from metaCampaignId for the ledger read
  });

  it("an ended campaign writes FINAL even when significance is unknown", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "camp_1", fresh: pausedFresh });
    expect(ok).toBe(true);
    expect(writeSpy.mock.calls[0][1].trigger).toBe("wrap_up"); // not strategy_decision
  });

  // The analysis makes an outside campaign's plan on its first read; this step never makes one.
  it("no-ops when the campaign has no plan, and creates none", async () => {
    const captures = {};
    const admin = fakeAdminRows({ [`campaigns.meta_campaign_id=meta_x`]: { id: ENTITY } }, captures);
    const ok = await maybeCrystallizeLearnings({ adminClient: admin, userId: "u1", metaCampaignId: "meta_x", fresh: pausedFresh });
    expect(ok).toBe(false);
    expect(captures.insert).toBeUndefined();
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it("crystallizes an outside campaign from the start date Meta reported", async () => {
    const plan = { id: "imp1", campaign_entity_id: ENTITY, plan_data: { source: "meta_inferred", schedule: { start_date: "2026-01-01" } } };
    const admin = fakeAdminRows({
      [`campaigns.meta_campaign_id=meta_x`]: { id: ENTITY },
      [`campaign_plans.campaign_entity_id=${ENTITY}`]: plan,
    });
    const ok = await maybeCrystallizeLearnings({ adminClient: admin, userId: "u1", metaCampaignId: "meta_x", fresh: pausedFresh });
    expect(ok).toBe(true);
    expect(writeSpy.mock.calls[0][1]).toMatchObject({ plan: { id: "imp1" }, trigger: "wrap_up" });
  });

  it("writes learnings for a finished campaign with a launch date", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "camp_1", fresh: pausedFresh });
    expect(ok).toBe(true);
    expect(writeSpy).toHaveBeenCalledTimes(1);
    const [, args] = writeSpy.mock.calls[0];
    expect(args).toMatchObject({ userId: "u1", plan: endedPlan, trigger: "wrap_up" });
  });

  it("no-ops on missing args", async () => {
    expect(await maybeCrystallizeLearnings({ adminClient: null, userId: "u1", metaCampaignId: "c", fresh: pausedFresh })).toBe(false);
    expect(await maybeCrystallizeLearnings({ adminClient: fakeAdmin(endedPlan), userId: "u1", metaCampaignId: "c", fresh: null })).toBe(false);
  });
});
