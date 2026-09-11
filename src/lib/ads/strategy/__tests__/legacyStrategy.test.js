import { describe, it, expect } from "vitest";
import { STATUS, SOURCE, CAMPAIGN_STRATEGY_KEY } from "../strategyShape";
import { projectLegacyFields, readStrategyWithLegacy } from "../legacyStrategy";
import { applyStrategyPatch } from "../applyStrategyPatch";
import { fieldValue, fieldStatus, wasAgreed } from "../readStrategy";
import {
  CAMPAIGN_DIAGNOSIS_KEY, persistDiagnosisFacts, settleCampaignDiagnosis,
} from "@/lib/ads/business/campaignDiagnosis";
import { buildEconomicsPin } from "@/lib/ads/business/economicsPin";

const P = "prod-1";

/** The same round-tripping double the other suites use. */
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

describe("projecting the real writers' output", () => {
  /**
   * ⚠️ THE WRITERS BUILD THE FIXTURE, NOT THE TEST. The awareness bug survived for
   * months because every test on the reader side hand-wrote a shape no writer produced.
   * These run the genuine persist functions and read what they actually left behind.
   */
  it("carries an economics pin into objective + economics", async () => {
    const { api, state } = sb();
    const pin = buildEconomicsPin({
      productId: P,
      objective: "LEADS",
      objectiveOrigin: "user_stated",
      projectedCpaCents: 4200,
      projectedRangeCents: { low: 3000, mid: 4200, high: 6000 },
      projectedSource: "category",
      projectedConfidence: "low",
      engine: "chat",
      pinnedAtIso: "2026-09-11T00:00:00Z",
    });
    state.metadata = { economics_pin: pin };

    const fields = projectLegacyFields({ metadata: state.metadata }, { productId: P });
    // ⚠️ ONE SHAPE. set_campaign_goal records {objective, why} because the REASON is the
    // point of the goal beat; the pin and the diagnosis carry a bare string. Normalized
    // here so no reader has to know which producer it was handed.
    expect(fields.objective.value).toEqual({ objective: "LEADS", why: null });
    expect(fields.objective.source).toBe(SOURCE.OWNER_STATED);
    expect(fields.economics.value.projected_cpa_cents).toBe(4200);
    // Computed, so never attributable to the owner.
    expect(fields.economics.source).toBe(SOURCE.BLOT_DERIVED);
    expect(api).toBeTruthy();
  });

  it("a blot-inferred objective is settled but not the owner's word", () => {
    const pin = buildEconomicsPin({
      productId: P, objective: "SALES", objectiveOrigin: "blot_inferred",
      projectedCpaCents: 6000, projectedRangeCents: { mid: 6000 },
      engine: "plan", pinnedAtIso: "t",
    });
    const fields = projectLegacyFields({ metadata: { economics_pin: pin } }, { productId: P });
    expect(fields.objective.status).toBe(STATUS.SETTLED);
    expect(fields.objective.source).toBe(SOURCE.BLOT_DERIVED);
  });

  it("an unanswered diagnosis is usable but not attributable", async () => {
    const { api, state } = sb();
    const conversation = { metadata: {} };
    await persistDiagnosisFacts({
      supabase: api, userId: "u1", conversationId: "c1", conversation,
      productId: P,
      facts: { break_even_cents: 12000 },
      mustNotClaim: ["past_winners"],
      firstCampaign: true,
      proposedAtIso: "2026-09-11T00:00:00Z",
      userTurnCount: 3,
    });

    const doc = readStrategyWithLegacy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "diagnosis")).toBe(STATUS.SETTLED);
    expect(fieldValue(doc, "diagnosis").must_not_claim).toEqual(["past_winners"]);
    // Nothing was agreed — the read has not even been shown yet.
    expect(wasAgreed(doc, "diagnosis")).toBe(false);
  });

  it("settles the derived fields once the owner answers, and attributes a correction", async () => {
    const { api, state } = sb();
    const conversation = { metadata: {} };
    await persistDiagnosisFacts({
      supabase: api, userId: "u1", conversationId: "c1", conversation,
      productId: P, facts: {}, mustNotClaim: [], firstCampaign: false,
      proposedAtIso: "2026-09-11T00:00:00Z", userTurnCount: 2,
    });
    await settleCampaignDiagnosis({
      supabase: api, userId: "u1", conversationId: "c1", conversation,
      outcome: "corrected",
      awareness: "product_aware",
      buyerThesis: { does_today: "hires an agency", believes: "it needs a specialist" },
      objective: "LEADS",
      offer: null,
      ownerSaid: "they already know us, it is leads not sales",
      settledAtIso: "2026-09-11T00:05:00Z",
    });

    const doc = readStrategyWithLegacy({ metadata: state.metadata }, { productId: P });
    expect(fieldValue(doc, "awareness")).toBe("product_aware");
    expect(wasAgreed(doc, "awareness")).toBe(true);
    expect(fieldValue(doc, "buyer_thesis").does_today).toBe("hires an agency");
    // ⚠️ null offer is "full price", a real decision — not an absent field.
    expect(fieldStatus(doc, "offer")).toBe(STATUS.SETTLED);
    expect(fieldValue(doc, "offer")).toBeNull();
  });

  it("a skipped diagnosis ends the rung without endorsing its contents", async () => {
    const { api, state } = sb();
    const conversation = { metadata: {} };
    await persistDiagnosisFacts({
      supabase: api, userId: "u1", conversationId: "c1", conversation,
      productId: P, facts: {}, mustNotClaim: [], firstCampaign: false,
      proposedAtIso: "t", userTurnCount: 1,
    });
    await settleCampaignDiagnosis({
      supabase: api, userId: "u1", conversationId: "c1", conversation,
      outcome: "skipped", awareness: "solution_aware", settledAtIso: "t2",
    });

    const doc = readStrategyWithLegacy({ metadata: state.metadata }, { productId: P });
    expect(fieldStatus(doc, "awareness")).toBe(STATUS.PROPOSED);
    expect(wasAgreed(doc, "awareness")).toBe(false);
  });

  it("normalizes the offer's two shapes into one", () => {
    // The diagnosis stores a bare phrase; the build takes a structured object. Readers
    // downstream should never have to know which one they got.
    const meta = {
      [CAMPAIGN_DIAGNOSIS_KEY]: {
        product_id: P, proposed_at: "t", settled_at: "t2", outcome: "approved",
        offer: "20% off your first order",
      },
    };
    const doc = readStrategyWithLegacy({ metadata: meta }, { productId: P });
    const offer = fieldValue(doc, "offer");
    expect(offer.description).toBe("20% off your first order");
    // ⚠️ Never invented: a margin number nobody computed must not look computed.
    expect(offer.margin_impact_pct_points).toBeNull();
  });

  it("scenes are settled only when every shot has a go", () => {
    const partial = { metadata: { approved_ad_scenes: [{ ad_index: 0, approved_at: "t" }, { ad_index: 1 }] } };
    expect(fieldStatus(readStrategyWithLegacy(partial, { productId: P }), "scenes")).toBe(STATUS.PROPOSED);

    const all = { metadata: { approved_ad_scenes: [{ ad_index: 0, approved_at: "t" }, { ad_index: 1, approved_at: "t" }] } };
    expect(fieldStatus(readStrategyWithLegacy(all, { productId: P }), "scenes")).toBe(STATUS.SETTLED);
  });
});

describe("precedence", () => {
  it("a corrected objective outranks the pin that lags it", () => {
    // ⚠️ The live failure: the owner typed "leads" and the pin still said SALES for
    // eleven minutes, so the ad set was built optimizing for PURCHASE.
    const meta = {
      economics_pin: buildEconomicsPin({
        productId: P, objective: "SALES", objectiveOrigin: "blot_inferred",
        projectedCpaCents: 6000, projectedRangeCents: { mid: 6000 }, engine: "chat", pinnedAtIso: "t",
      }),
      [CAMPAIGN_DIAGNOSIS_KEY]: {
        product_id: P, proposed_at: "t", settled_at: "t2", outcome: "corrected", objective: "LEADS",
      },
    };
    expect(fieldValue(readStrategyWithLegacy({ metadata: meta }, { productId: P }), "objective"))
      .toEqual({ objective: "LEADS", why: null });
  });

  it("the real document wins field by field, never wholesale", () => {
    // ⚠️ The bug this prevents: the first tool to adopt the document blanking every
    // field it does not yet write.
    const real = applyStrategyPatch(null, {
      name: "budget", value: { daily_cents: 45000 },
      source: SOURCE.OWNER_STATED, productId: P, nowIso: "t",
    });
    const meta = {
      [CAMPAIGN_STRATEGY_KEY]: real,
      [CAMPAIGN_DIAGNOSIS_KEY]: {
        product_id: P, proposed_at: "t", settled_at: "t2", outcome: "approved", awareness: "unaware",
      },
    };
    const doc = readStrategyWithLegacy({ metadata: meta }, { productId: P });
    expect(fieldValue(doc, "budget").daily_cents).toBe(45000);
    expect(fieldValue(doc, "awareness")).toBe("unaware");
  });

  it("the document's own field beats the legacy projection of the same field", () => {
    const real = applyStrategyPatch(null, {
      name: "awareness", value: "most_aware",
      source: SOURCE.OWNER_CORRECTED, productId: P, nowIso: "t",
    });
    const meta = {
      [CAMPAIGN_STRATEGY_KEY]: real,
      [CAMPAIGN_DIAGNOSIS_KEY]: {
        product_id: P, proposed_at: "t", settled_at: "t2", outcome: "approved", awareness: "unaware",
      },
    };
    expect(fieldValue(readStrategyWithLegacy({ metadata: meta }, { productId: P }), "awareness")).toBe("most_aware");
  });

  it("is product-scoped on both halves", () => {
    const meta = {
      economics_pin: buildEconomicsPin({
        productId: "other", objective: "SALES", projectedCpaCents: 6000,
        projectedRangeCents: { mid: 6000 }, engine: "chat", pinnedAtIso: "t",
      }),
      [CAMPAIGN_DIAGNOSIS_KEY]: { product_id: "other", proposed_at: "t", awareness: "unaware" },
    };
    expect(readStrategyWithLegacy({ metadata: meta }, { productId: P })).toBeNull();
  });

  it("returns null when there is genuinely nothing", () => {
    expect(readStrategyWithLegacy({ metadata: {} }, { productId: P })).toBeNull();
    expect(readStrategyWithLegacy(null, { productId: P })).toBeNull();
  });
});

describe("the objective has one shape whoever wrote it", () => {
  it("normalizes Meta's own form and strips the prefix", () => {
    // The pin stores "OUTCOME_LEADS" in some paths and "LEADS" in others.
    const meta = { economics_pin: { product_id: P, objective: "OUTCOME_LEADS", projected_cpa_cents: 1, projected_cpa_range_cents: { mid: 1 } } };
    expect(fieldValue(readStrategyWithLegacy({ metadata: meta }, { productId: P }), "objective"))
      .toEqual({ objective: "LEADS", why: null });
  });

  it("a blot-inferred objective is NOT the owner having decided", () => {
    // ⚠️ THIS IS WHAT OPENS THE GOAL RUNG. The pin always carries an objective — it
    // defaults to SALES — so if a derived one counted as agreed, the rung could never
    // open and the campaign would be priced for a goal nobody chose.
    const meta = {
      economics_pin: {
        product_id: P, objective: "SALES", objective_origin: "blot_inferred",
        projected_cpa_cents: 1, projected_cpa_range_cents: { mid: 1 },
      },
    };
    const doc = readStrategyWithLegacy({ metadata: meta }, { productId: P });
    expect(fieldValue(doc, "objective").objective).toBe("SALES");
    expect(wasAgreed(doc, "objective")).toBe(false);
  });

  it("an objective the owner stated themselves closes the rung", () => {
    const meta = {
      economics_pin: {
        product_id: P, objective: "LEADS", objective_origin: "user_stated",
        projected_cpa_cents: 1, projected_cpa_range_cents: { mid: 1 },
      },
    };
    expect(wasAgreed(readStrategyWithLegacy({ metadata: meta }, { productId: P }), "objective")).toBe(true);
  });
});
