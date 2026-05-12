/**
 * Minimal-safe-fallback plan generator.
 *
 * Used when the LLM articulator + sanity-check retry both fail. Synthesizes
 * a plan directly from decision_context.recommendation.primary_path. No LLM
 * call. Always passes validation by construction (uses only fields the math
 * layer already approved).
 *
 * Trade-off: less articulate than LLM-generated, but always lands. Logs to
 * event_logs so engineering can identify the prompt-tuning regression that
 * caused the fallback.
 */

export function buildMinimalSafePlan({ decisionContext, workingDraft, contextSnapshot }) {
  const rec = decisionContext?.recommendation?.primary_path;
  const audiences = contextSnapshot?.meta?.audiences || [];
  const userInputs = workingDraft?.user_inputs || {};

  if (!rec || rec.campaign_structure === "no_viable_path") {
    // No viable plan even from the math layer. Return null; caller surfaces
    // a "we can't propose a plan with current inputs" attention blocker.
    return null;
  }

  const userBudget = userInputs.budget_intent?.amount_cents || 0;
  const period = userInputs.budget_intent?.period === "lifetime" ? "lifetime" : "daily";

  const product = contextSnapshot?.business?.products?.find(
    (p) => p.id === userInputs.product_id_choice,
  );
  const productName = product?.name || product?.title || "your product";

  // Resolve customer-list exclusion. If user picked an audience id, look up the
  // past_customers_audience_id from the audiences context (Meta needs the
  // audience ID, not the customer_lists row UUID).
  const customerListChoice = userInputs.customer_list_choice;
  const excludedCustomAudiences = [];
  if (customerListChoice && customerListChoice !== "cold_prospecting") {
    const list = audiences.find((a) => a.id === customerListChoice);
    if (list?.past_customers_audience_id) {
      excludedCustomAudiences.push({
        audience_id: list.past_customers_audience_id,
        reason: "Skip past customers from cold prospecting (don't pay to re-target buyers).",
      });
    }
  }

  const geo = userInputs.geo_intent || { countries: ["US"] };

  return {
    campaigns: [
      {
        purpose: "combined",
        campaign_role: "combined",
        objective: "OUTCOME_SALES",
        delivery_type: rec.delivery_type,
        catalog_id: rec.delivery_type === "ADVANTAGE_PLUS_SHOPPING"
          ? (contextSnapshot?.meta?.product_catalog?.catalog_id || null)
          : null,
        budget_level: rec.delivery_type.includes("CBO") ? "campaign" : "adset",
        budget_cents: userBudget,
        budget_period: period,
        budget_pct_of_plan: 100,
        special_ad_categories: [],
        ad_sets: [
          {
            name: `${productName} — ${rec.optimization_event} prospecting`,
            audience_role: "cold",
            targeting: {
              geo: {
                countries: Array.isArray(geo.countries) && geo.countries.length > 0 ? geo.countries : ["US"],
                regions: geo.regions || undefined,
              },
              age: { min: 18, max: 65 },
              advantage_audience: !rec.delivery_type.includes("PLAIN"),
              custom_audiences: [],
              excluded_custom_audiences: excludedCustomAudiences,
            },
            optimization_event: rec.optimization_event,
            billing_event: "IMPRESSIONS",
            bid_strategy: "LOWEST_COST_WITHOUT_CAP",
            budget_split_pct: 100,
            budget_cents: userBudget,
            creative_brief: {
              angle_themes: ["lifestyle", "product_focus", "social_proof"],
              ad_count: 8,
              format_preference: "mixed",
              primary_cta: "SHOP_NOW",
              messaging_constraints: ["no numeric performance claims in copy"],
            },
            kill_rules: {
              ad_level: { spend_multiplier_no_conversion: 3.0, action: "pause" },
              ad_set_level: { cpa_over_target_for_days: 7, multiplier: 1.5, action: "pause" },
            },
            refresh_cadence_days: 14,
          },
        ],
      },
    ],
    hypothesis_bet: composeHypothesis(rec, product, contextSnapshot),
    restraint_reasons: (decisionContext?.recommendation?.restraint_reasons || []).map((r) => ({
      not_doing: r.not_doing,
      reason: r.reason,
    })),
    decision_log: [
      {
        key: "fallback_used",
        choice: "minimal_safe_plan",
        considered: ["llm_articulated_plan"],
        reason: "LLM articulator failed sanity check after retry; synthesized plan from decision_context.recommendation.primary_path directly to keep the conversation moving. Engineering review the failed LLM output in event_logs.",
      },
      {
        key: "delivery_type_choice",
        choice: rec.delivery_type,
        considered: ["ADVANTAGE_PLUS_SHOPPING", "MANUAL_CBO_ADVANTAGE_AUDIENCE"],
        reason: rec.reasoning,
      },
      {
        key: "optimization_event_choice",
        choice: rec.optimization_event,
        considered: ["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"],
        reason: `Picked from decision_context.recommendation.primary_path.optimization_event (${rec.optimization_event}).`,
      },
    ],
  };
}

function composeHypothesis(rec, product, contextSnapshot) {
  // Keep under 200 chars (schema constraint). Lead with the bet, no jargon.
  const productName = product?.name || product?.title || "this product";
  const event = rec.optimization_event?.toLowerCase().replace("_", " ") || "conversion";
  const tactic = rec.delivery_type === "ADVANTAGE_PLUS_SHOPPING"
    ? "Advantage+ Shopping picks products and creative per user."
    : "Sales campaign with Advantage+ Audience expansion.";
  const text = `Capture ${event} intent for ${productName} via broad targeting. ${tactic}`;
  return text.length > 200 ? text.slice(0, 197) + "..." : text;
}
