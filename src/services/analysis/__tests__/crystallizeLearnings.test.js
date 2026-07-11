import { describe, it, expect, vi, beforeEach } from "vitest";

const writeSpy = vi.fn(() => Promise.resolve());
vi.mock("../writeProductLearnings", () => ({
  writeProductLearnings: (client, args) => writeSpy(client, args),
}));

// Inferred-plan generation does live Meta I/O — mock it. Default: can't generate.
const genSpy = vi.fn(() => Promise.resolve({ planData: null }));
vi.mock("../runInferredPlanGeneration", () => ({
  runInferredPlanGeneration: (args) => genSpy(args),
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

// No plan anywhere; the campaigns lookup returns an entity id; insert() captures
// its payload and returns the generated row (for the generate path).
function fakeAdminNoPlan(insertedPlan = null, captures = {}) {
  return {
    from: (table) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () => builder,
        maybeSingle: () => Promise.resolve({ data: table === "campaigns" ? { id: "entity_x" } : null }),
        insert: (payload) => { captures.insert = payload; return { select: () => ({ single: () => Promise.resolve({ data: insertedPlan }) }) }; },
      };
      return builder;
    },
  };
}

describe("resolvePlanForCampaign", () => {
  // Older inferred plan: found by campaign_id, but campaign_entity_id was never
  // stored — so product resolution would be orphaned unless we backfill the link.
  it("backfills the entity link in-memory when an existing plan lacks it", async () => {
    const oldPlan = { id: "old1", campaign_id: "meta_z", plan_data: {} }; // no campaign_entity_id
    const admin = {
      from: (table) => {
        const eqs = {};
        const b = {
          select: () => b, eq: (c, v) => { eqs[c] = v; return b; }, order: () => b, limit: () => b,
          maybeSingle: () => Promise.resolve({
            data: table === "campaigns" ? { id: "entity_z" } : ("campaign_id" in eqs ? oldPlan : null),
          }),
        };
        return b;
      },
    };
    const plan = await resolvePlanForCampaign(admin, "u1", "meta_z");
    expect(plan.id).toBe("old1");
    expect(plan.campaign_entity_id).toBe("entity_z"); // resolved from campaigns, in-memory
  });
});

describe("maybeCrystallizeLearnings", () => {
  beforeEach(() => {
    writeSpy.mockClear();
    genSpy.mockClear();
    genSpy.mockResolvedValue({ planData: null });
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

  it("no-ops when there's no plan and none can be generated (no Meta)", async () => {
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdmin(null), userId: "u1", metaCampaignId: "camp_1", fresh: pausedFresh });
    expect(ok).toBe(false);
    expect(writeSpy).not.toHaveBeenCalled();
  });

  it("generates the living plan when the campaign has none, links it to the entity, then crystallizes", async () => {
    // Imported campaign that never had its plan tab opened → no plan row anywhere.
    const genPlan = { id: "gen1", campaign_id: "meta_x", plan_data: { game_plan: { launch_date: "2026-01-01", duration_days: 14 } } };
    genSpy.mockResolvedValue({ planData: genPlan.plan_data });
    const captures = {};
    const ok = await maybeCrystallizeLearnings({ adminClient: fakeAdminNoPlan(genPlan, captures), userId: "u1", metaCampaignId: "meta_x", fresh: pausedFresh });
    expect(ok).toBe(true);
    expect(genSpy).toHaveBeenCalledOnce(); // it generated the living plan
    // Linked to the campaign entity so the learning can resolve a product later.
    expect(captures.insert).toMatchObject({ campaign_id: "meta_x", campaign_entity_id: "entity_x", source: "meta_inferred" });
    expect(writeSpy.mock.calls[0][1].plan.id).toBe("gen1"); // and crystallized against it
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
