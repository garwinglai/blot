import { describe, it, expect } from "vitest";
import { recordBuiltPlan, economicsFromPlan, narrativeFromPlan, structureFromPlan, geoFromPlan } from "../recordBuiltPlan";
import { recordOfferDecision } from "../recordOffer";
import { STATUS, SOURCE, CAMPAIGN_STRATEGY_KEY } from "../strategyShape";
import { readStrategy, fieldValue, fieldStatus, wasAgreed, staleFields } from "../readStrategy";
import { applyStrategyPatch } from "../applyStrategyPatch";

const P = "p1";
const PRODUCT = { id: P, price_cents: 3495, margin_percent: 89, product_type: "one_time" };
const ARGS = { userId: "u1", conversationId: "c1" };

/** A plan the emit would produce: revenue per order is the unit price, not the basket. */
const PLAN = {
  economics: {
    price_cents: 3495,
    aov_cents: 9900,
    revenue_per_order_cents: 3495,
    margin_percent: 89,
    target_cpa_cents: 2178,
    expected_cpa_cents: 2600,
  },
};

function sb(initialMeta = {}) {
  const state = { metadata: { ...initialMeta } };
  const api = {
    from() { return api; },
    select() { return api; },
    eq() { return api; },
    maybeSingle() { return Promise.resolve({ data: { metadata: state.metadata }, error: null }); },
    update(patch) {
      state.metadata = patch.metadata;
      return { eq: () => ({ eq: () => Promise.resolve({ error: null }) }) };
    },
  };
  return { api, state };
}

describe("economicsFromPlan", () => {
  it("derives break-even from the same two numbers the plan used", () => {
    // ⚠️ plan_data carries the TARGET cpa (break-even less the contribution buffer),
    // never break-even itself. Deriving it from revenue × margin means it cannot
    // disagree with the brief.
    const e = economicsFromPlan(PLAN);
    expect(e.break_even_cents).toBe(3111);
    expect(e.revenue_per_order_cents).toBe(3495);
    expect(e.target_cpa_cents).toBe(2178);
    expect(e.projected_cpa_cents).toBe(2600);
  });

  it("never reaches for the basket AOV", () => {
    expect(economicsFromPlan(PLAN).revenue_per_order_cents).not.toBe(9900);
  });

  it("returns null rather than a half-built shape", () => {
    expect(economicsFromPlan({})).toBeNull();
    expect(economicsFromPlan(null)).toBeNull();
  });

  it("leaves a number null when the plan does not have it", () => {
    const e = economicsFromPlan({ economics: { revenue_per_order_cents: 3495, margin_percent: 89 } });
    expect(e.target_cpa_cents).toBeNull();
    expect(e.projected_cpa_cents).toBeNull();
    expect(e.break_even_cents).toBe(3111);
  });
});

describe("recordBuiltPlan", () => {
  it("writes the offer and the economics, and leaves NOTHING stale", async () => {
    // ⚠️ THE WHOLE POINT. By build time the offer is already folded into the plan's
    // economics, so cascading here would tell the owner to re-check the most current
    // numbers in the system.
    const { api, state } = sb();
    const conversation = { metadata: state.metadata };

    const res = await recordBuiltPlan({
      supabase: api, ...ARGS, conversation, productId: P,
      offer: { type: "discount_percent", description: "20% off first order", margin_impact_pct_points: 20 },
      planData: PLAN,
    });

    expect(res.recorded).toBe(true);
    expect(res.wrote).toEqual(["offer", "economics"]);

    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(staleFields(doc)).toEqual([]);
    expect(fieldStatus(doc, "offer")).toBe(STATUS.SETTLED);
    expect(fieldStatus(doc, "economics")).toBe(STATUS.SETTLED);
    expect(fieldValue(doc, "economics").break_even_cents).toBe(3111);
  });

  it("does not knock over the economics it is about to write", async () => {
    // Ordering guard: an earlier settled economics must not be left flagged by the
    // offer write that precedes the fresh one.
    const seeded = applyStrategyPatch(null, {
      name: "economics", value: { break_even_cents: 9999 },
      status: STATUS.SETTLED, source: SOURCE.BLOT_DERIVED, productId: P, nowIso: "t",
    });
    const { api, state } = sb({ [CAMPAIGN_STRATEGY_KEY]: seeded });

    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "bundle", description: "2-pack", aov_impact_pct: 40 },
      planData: PLAN,
    });

    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "economics")).toBe(STATUS.SETTLED);
    expect(fieldValue(doc, "economics").break_even_cents).toBe(3111);
  });

  it("the build settles the offer, so nothing re-proposes one that is live", async () => {
    const { api, state } = sb();
    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "guarantee", description: "60-day money back" }, planData: PLAN,
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(wasAgreed(doc, "offer")).toBe(true);
  });

  it("full price at build is recorded as the decision it is", async () => {
    const { api, state } = sb();
    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: null, planData: PLAN,
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "offer")).toBe(STATUS.SETTLED);
    expect(fieldValue(doc, "offer")).toBeNull();
  });

  it("still records the offer when the plan carries no economics", async () => {
    const { api, state } = sb();
    const res = await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "bundle", description: "2-pack" }, planData: {},
    });
    expect(res.wrote).toEqual(["offer"]);
  });

  it("refuses without a product rather than writing onto nothing", async () => {
    const { api } = sb();
    const res = await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: {}, productId: null, offer: null, planData: PLAN,
    });
    expect(res.recorded).toBe(false);
    expect(res.skipped).toBe("no_product");
  });
});

describe("the conversation and the build agree", () => {
  it("the phrase agreed in chat becomes the structured offer the plan ran", async () => {
    // ⚠️ THE DIVERGENCE THIS CLOSES. The diagnosis records a phrase with no margin
    // number; the build carries the object break-even actually depends on. They were
    // two records of one decision and nothing reconciled them.
    const { api, state } = sb();
    const conversation = { metadata: state.metadata };

    await recordOfferDecision({
      supabase: api, ...ARGS, conversation, productId: P,
      offer: "20% off your first order", outcome: "approved",
      product: PRODUCT, projectedCpaCents: 2600,
    });

    let doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "offer").description).toBe("20% off your first order");
    // A phrase carries no margin, so break-even could not move yet — and the field
    // says so honestly rather than inventing a number.
    expect(fieldValue(doc, "offer").margin_impact_pct_points).toBeNull();

    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: { type: "discount_percent", description: "20% off your first order", margin_impact_pct_points: 20 },
      planData: PLAN,
    });

    doc = readStrategy({ metadata: state.metadata }, { productId: P });
    const offer = fieldValue(doc, "offer");
    expect(offer.type).toBe("discount_percent");
    expect(offer.margin_impact_pct_points).toBe(20);
    // One record, current on both halves, and nothing left flagged.
    expect(staleFields(doc)).toEqual([]);
  });
});

/**
 * ⚠️ THE REASONING BLOT ALREADY PAYS FOR AND THROWS AWAY.
 *
 * The strategy choice writes `bet` — its plain-language thesis for why the campaign is
 * shaped this way — on every single build. Its only readers are the re-strategize-on-edit
 * path, so the owner has never seen a word of it. `restraint_reasons` (what the plan is
 * deliberately NOT doing) does reach the brief, and is recorded here beside it.
 */
describe("the strategy's reasoning is kept, not regenerated", () => {
  const PLAN_WITH_REASONING = {
    ...PLAN,
    proposed_plan_meta: {
      choice: { bet: "Their page already sells to people comparing options, so spend buys reach against the comparison, not education." },
    },
    restraint_reasons: [
      { not_doing: "A second ad set for retargeting", reason: "This budget funds one ad set out of the learning phase; splitting it makes both unreadable." },
      { not_doing: "Interest targeting", reason: "Broad plus Advantage+ finds the buyer at this spend." },
    ],
  };

  it("lifts the bet and the restraints onto the document", async () => {
    const { api, state } = sb();
    const res = await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: null, planData: PLAN_WITH_REASONING,
    });
    expect(res.wrote).toContain("reasoning");

    const doc = state.metadata[CAMPAIGN_STRATEGY_KEY];
    expect(doc.bet).toMatch(/comparing options/);
    expect(doc.restraints).toHaveLength(2);
    expect(doc.restraints[0].not_doing).toBe("A second ad set for retargeting");
    expect(doc.restraints[0].reason).toMatch(/unreadable/);
  });

  it("drops a restraint missing either half rather than half-rendering it", () => {
    const { restraints } = narrativeFromPlan({
      restraint_reasons: [
        { not_doing: "Something", reason: "" },
        { reason: "orphan reason" },
        { not_doing: "Interest targeting", reason: "Broad finds them." },
      ],
    });
    expect(restraints).toHaveLength(1);
    expect(restraints[0].not_doing).toBe("Interest targeting");
  });

  it("a later build with no bet does not erase the one already recorded", async () => {
    // ⚠️ The deterministic fallback path produces no choice object. A rebuild that
    // happens to take it must not wipe reasoning the owner may already have read.
    const { api, state } = sb();
    const conversation = { metadata: state.metadata };
    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation, productId: P,
      offer: null, planData: PLAN_WITH_REASONING,
    });
    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: null, planData: PLAN,
    });
    expect(state.metadata[CAMPAIGN_STRATEGY_KEY].bet).toMatch(/comparing options/);
    expect(state.metadata[CAMPAIGN_STRATEGY_KEY].restraints).toHaveLength(2);
  });

  it("says nothing when the strategist wrote nothing", async () => {
    const { api, state } = sb();
    const res = await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: null, planData: PLAN,
    });
    expect(res.wrote).not.toContain("reasoning");
    expect(narrativeFromPlan(PLAN).bet).toBeNull();
    expect(narrativeFromPlan(null).restraints).toEqual([]);
  });
});

/**
 * ## The last two fields that had no writer at all
 *
 * ⚠️ `structure` WAS NEVER EVEN PROJECTED. The legacy adapter covers the old metadata
 * keys, and there was no old key holding the campaign's shape — so nothing downstream
 * could tell a plan shaped two-ad-sets-75/25 from one nobody had shaped yet. `geo` was
 * projected only from `campaign_geo_address`, the local-business street address, which
 * says nothing about a plan targeting three countries.
 */
describe("structureFromPlan", () => {
  const twoAdSets = {
    budget_type: "CBO",
    optimization_event: "PURCHASE",
    campaigns: [{
      ad_sets: [
        { role: "prospecting", budget_split_pct: 75, ads_per_ad_set: 4, targeting: { geo_locations: { countries: ["US"] } } },
        { role: "retention", budget_split_pct: 25, ads_per_ad_set: 4, targeting: { geo_locations: { countries: ["US", "CA"] } } },
      ],
    }],
  };

  it("records the shape the plan actually shipped with", () => {
    const s = structureFromPlan(twoAdSets);
    expect(s.ad_set_count).toBe(2);
    expect(s.budget_split_pct).toEqual([75, 25]);
    expect(s.roles).toEqual(["prospecting", "retention"]);
    expect(s.budget_type).toBe("CBO");
    expect(s.optimization_event).toBe("PURCHASE");
  });

  it("reads a flat ad_sets plan as well as a campaigns-nested one", () => {
    expect(structureFromPlan({ ad_sets: [{ role: "prospecting" }] }).ad_set_count).toBe(1);
  });

  it("says nothing rather than inventing a shape from an empty plan", () => {
    expect(structureFromPlan({})).toBeNull();
    expect(structureFromPlan(null)).toBeNull();
  });
});

describe("geoFromPlan", () => {
  /** ⚠️ ONE campaign, one geo. Per-ad-set storage must not become two answers. */
  it("unions the countries across ad sets instead of recording each one", () => {
    const g = geoFromPlan({
      campaigns: [{
        ad_sets: [
          { targeting: { geo_locations: { countries: ["US"] } } },
          { targeting: { geo_locations: { countries: ["US", "CA"] } } },
        ],
      }],
    });
    expect(g.countries).toEqual(["CA", "US"]);
  });

  it("counts custom locations so a local campaign is not read as nationwide", () => {
    const g = geoFromPlan({
      ad_sets: [{ targeting: { geo_locations: { countries: [], custom_locations: [{ lat: 1, lng: 2 }] } } }],
    });
    expect(g.custom_location_count).toBe(1);
  });

  it("says nothing when the plan targets nowhere", () => {
    expect(geoFromPlan({ ad_sets: [{ targeting: {} }] })).toBeNull();
  });
});

describe("recordBuiltPlan writes the shape and the geo", () => {
  it("settles both off the emitted plan", async () => {
    const { api, state } = sb();
    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: null,
      planData: {
        ...PLAN,
        budget_type: "CBO",
        campaigns: [{ ad_sets: [{ role: "prospecting", budget_split_pct: 100, targeting: { geo_locations: { countries: ["US"] } } }] }],
      },
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "structure").ad_set_count).toBe(1);
    expect(fieldValue(doc, "geo").countries).toEqual(["US"]);
    expect(fieldStatus(doc, "structure")).toBe(STATUS.SETTLED);
    // Computed by the plan engine, so never put in the owner's mouth.
    expect(wasAgreed(doc, "structure")).toBe(false);
  });

  /**
   * ⚠️ `geo` INVALIDATES `structure`, and both are written here from the same plan. The
   * structure was built FOR this geo, so flagging it would mark the freshest value in
   * the document stale the instant it was written.
   */
  it("does not flag the structure it just wrote", async () => {
    const { api, state } = sb();
    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: null,
      planData: {
        ...PLAN,
        campaigns: [{ ad_sets: [{ role: "prospecting", targeting: { geo_locations: { countries: ["US"] } } }] }],
      },
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(staleFields(doc)).toEqual([]);
  });
});

/**
 * ## ⚠️ THE SHAPE THE DOCS DESCRIBE IS NOT THE SHAPE THE BUILD EMITS
 *
 * geoFromPlan was written against planDataSchema's example, which nests geo under
 * `targeting.geo_locations`. A real build emits it FLAT — `targeting.countries`. So on
 * 2026-09-12 a national US campaign recorded no geo at all while `structure`, written
 * from the same plan in the same breath, came out fine. This fixture is the targeting
 * object lifted verbatim from that plan.
 */
describe("geoFromPlan reads the shape a real build produces", () => {
  const REAL_FLAT = {
    campaigns: [{
      ad_sets: [{
        role: "prospecting",
        targeting: {
          cities: [], age_max: 65, age_min: 18, regions: [], countries: ["US"],
          interests: [], custom_audiences: [], custom_locations: [],
          advantage_audience: true, excluded_custom_audiences: [],
        },
      }],
    }],
  };

  it("reads the flat keys the build actually writes", () => {
    expect(geoFromPlan(REAL_FLAT)).toMatchObject({ countries: ["US"], regions: [], cities: [] });
  });

  it("still reads the nested form, because both exist depending on the path", () => {
    const nested = { ad_sets: [{ targeting: { geo_locations: { countries: ["CA"], regions: [] } } }] };
    expect(geoFromPlan(nested).countries).toEqual(["CA"]);
  });

  it("records a local campaign's cities rather than reading it as nationwide", () => {
    const local = { ad_sets: [{ targeting: { countries: [], cities: [{ name: "Atlanta" }], custom_locations: [{ lat: 1 }] } }] };
    const g = geoFromPlan(local);
    expect(g.cities).toEqual(["Atlanta"]);
    expect(g.custom_location_count).toBe(1);
  });

  it("records the geo end to end off a real-shaped plan", async () => {
    const { api, state } = sb();
    await recordBuiltPlan({
      supabase: api, ...ARGS, conversation: { metadata: state.metadata }, productId: P,
      offer: null, planData: { ...PLAN, ...REAL_FLAT },
    });
    const doc = readStrategy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "geo").countries).toEqual(["US"]);
  });
});
