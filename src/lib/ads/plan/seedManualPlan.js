/**
 * seedManualPlan — the starting plan_data for a campaign the OWNER is building.
 *
 * The shape is the same v5 plan_data a Blot-built campaign uses (see
 * llmPlanToPlanData), so the manual draft flows through the same editors, the
 * same review, and the same Meta push. What differs is what is filled in.
 *
 * ⚠️ IT DELIBERATELY LEAVES BLANKS. It would be easy to run the objective's
 * deterministic builder here and hand back a fully-populated plan — that is what
 * those builders are for. But the owner picked this path to make these calls
 * themselves, and a pre-filled budget, schedule, region, and conversion event
 * are exactly the calls they came to make. Worse, the builders emit AUDIT
 * ENTRIES explaining each decision in Blot's voice, so a plan Blot never
 * reasoned about would ship with paragraphs claiming it had.
 *
 * So the rule is: fill in what META ITSELF defaults (auction buying, automatic
 * bidding, campaign-level budget, Advantage+ placements, 18–65) and leave every
 * genuine decision empty, where lib/ads/plan/completeness will report it as
 * missing and the builder will mark it with a ⚠.
 *
 * The objective is one of those blanks: the draft saves before it's chosen, so
 * the owner can leave and return, and pick it on the campaign page with chat
 * beside it rather than in a modal on the way in. It is asked there the way
 * every other unfilled setting is — the Campaign objective field, ringed and
 * marked "Needs your input" by completeness — and NOT as a card of its own, so
 * a hand-built draft and a Blot-built one are the same page.
 *
 * Pure — no IO.
 */

import { normalizeToBlotObjective, toMetaObjective } from "@/lib/ads/business/objectiveMapping";
import { buildCampaignName } from "./naming";

/**
 * @param {Object} args
 * @param {string} [args.objective] — Meta objective enum (OUTCOME_SALES, …).
 *   NORMALLY ABSENT: the objective is chosen on the campaign page, where Blot is
 *   reachable, rather than on the way to it (see CampaignDetailsSection).
 * @param {Object} [args.product] — the useProducts row this campaign advertises
 * @param {string} [args.brandName] — for the campaign's default name
 * @returns {Object} plan_data
 */
export function seedManualPlan({ objective = null, product = null, brandName = null } = {}) {
  const productName = product?.title || product?.name || null;

  /**
   * ⚠️ TWO SPELLINGS, TWO HOMES. The plan stores objective in BLOT form
   * ("SALES") — what resolveOptimization compares against — while each
   * campaign entry stores META form ("OUTCOME_SALES"), what push sends and
   * the brief renders. Writing one string to both pushes a Traffic plan as
   * link clicks. See buildObjectiveUpdate for the normal write path.
   */
  const blotObjective = objective ? normalizeToBlotObjective(objective) : null;
  const metaObjective = objective ? toMetaObjective(objective) : null;
  // The business stands in for the product when none is linked, same as a Blot-built plan.
  const campaignName = buildCampaignName({ productName: productName || brandName, objective });

  return {
    plan_version: "5.0",
    built_at: new Date().toISOString(),
    // How this draft came to exist. Read by the builder (to skip the automatic
    // creative generation a Blot-built plan fires) and by the chat prompt (to
    // put Blot in copilot mode rather than author mode). Nothing else branches
    // on it — the push and the editors treat both kinds identically.
    source: "manual",

    objective: blotObjective,
    constraint_regime: "standard",
    special_ad_categories: [],

    // Pixel is resolved at review time from the connected account, the same as
    // a Blot-built plan — pinning one here would claim a choice nobody made.
    pixel_id: null,

    campaigns: [{
      purpose: "combined",
      campaign_role: "primary",
      structure_type: "MANUAL",
      objective: metaObjective,
      // Meta's own defaults, and the ones that qualify a campaign for
      // Advantage+ budget. Every one is editable on the Campaign page.
      buying_type: "AUCTION",
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      budget_level: "campaign",
      budget_period: "daily",
      // ⚠️ NULL, NOT A NUMBER. A default budget is a spending decision made on
      // the owner's behalf, and it would read as complete on every surface that
      // checks for a value.
      budget_cents: null,
      special_ad_categories: [],
      ad_sets: [seedAdSet(0)],
    }],

    // Blank on purpose — see the header. completeness reports each of these.
    daily_budget_cents: null,
    budget_cents: null,
    budget_period: "daily",
    schedule: null,
    spend_cap_cents: null,

    // No CPA bar: those come from a costing pass this plan has not had. Leaving
    // them null is what stops the brief quoting a target nobody computed.
    target_cpa_cents: null,
    break_even_cpa_cents: null,
    expected_cpa_cents: null,

    creative_settings: { text_placement: null },

    product_focus: product
      ? {
          // ⚠️ `dbId` ONLY. On the product shape the API returns, `id` is the SHOPIFY id — falling
          // back to it would write a non-UUID into product_focus.product_id, which every later
          // lookup resolves to nothing. Not a crash: a plan quietly detached from its product.
          product_id: product.dbId || null,
          name: productName,
          price_cents: product.price_cents ?? null,
          margin_percent: product.margin_percent ?? null,
          image_url: product.images?.[0]?.url || null,
          landing_url: product.product_url || null,
        }
      : null,

    // Economics carried from the product so break-even math has real numbers
    // the moment a budget is entered. These are FACTS off the product record,
    // not decisions about this campaign.
    ...(product
      ? {
          price_cents: product.price_cents ?? null,
          aov_cents: product.aov_cents ?? null,
          margin_percent: product.margin_percent ?? null,
        }
      : {}),

    campaign_name: campaignName,

    audit: {
      created_at: new Date().toISOString(),
      generated_by: "manual_builder",
    },
  };
}

/**
 * One blank prospecting ad set. Carries the Meta-side defaults and nothing else:
 * no geo (the owner picks the region), no conversion event (the owner picks what
 * counts), no interests (broad is the right default and stays the right default
 * until someone decides otherwise).
 */
export function seedAdSet(index = 0) {
  return {
    // No stored name — buildAdSetName derives one from the audience and the
    // region, so the label follows the region the moment it is chosen instead
    // of freezing a geo nobody picked into the name Meta will receive.
    role: "cold",
    audience_type: "cold",
    ad_set_id_local: `local_cold_${index}`,
    billing_event: "IMPRESSIONS",
    optimization_event: null,
    targeting: {
      countries: [],
      regions: [],
      cities: [],
      custom_locations: [],
      // The existing flag for "nobody has chosen a location yet". It makes the
      // nav read "Location not set" rather than the "US" every geo label falls
      // back to, and preLaunchChecks already refuses to launch on it. Cleared
      // by the region editors the moment a region is set.
      geo_unresolved: true,
      age_min: 18,
      age_max: 65,
      // Advantage+ audience is Meta's default and usually its best setting; it
      // is also a REAL default rather than a decision dressed as one, because
      // leaving it off would mean choosing hand-picked targeting instead.
      advantage_audience: true,
      custom_audiences: [],
      excluded_custom_audiences: [],
      interests: [],
    },
  };
}
