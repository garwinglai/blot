/**
 * Auto-injection: ensure user's customer_list_choice is in
 * excluded_custom_audiences when they picked a real audience.
 *
 * NOT a check — this MUTATES the plan to add the exclusion. Belt-and-
 * suspenders against the LLM forgetting to wire exclusion despite explicit
 * prompt instruction. Push.js (Phase 0) ALSO injects defensively at push
 * time. Layered safety nets.
 *
 * Returns the (possibly-mutated) plan + a flag indicating whether injection
 * occurred. Caller logs the injection so engineering knows the LLM forgot.
 */

export function autoInjectExclusion(plan, ctx) {
  const customerListChoice = ctx?.working_draft?.user_inputs?.customer_list_choice;
  if (!customerListChoice || customerListChoice === "cold_prospecting") {
    return { plan, injected: false, audienceId: null };
  }

  // Resolve the customer_lists row id → past_customers_audience_id (Meta needs that one).
  const audiences = ctx?.context_snapshot?.meta?.audiences || [];
  const list = audiences.find((a) => a.id === customerListChoice);
  const audienceId = list?.past_customers_audience_id;
  if (!audienceId) {
    // List has no past_customers_audience_id (push to Meta failed); nothing to inject.
    return { plan, injected: false, audienceId: null };
  }

  if (!Array.isArray(plan?.campaigns)) return { plan, injected: false, audienceId };

  let injected = false;
  for (const campaign of plan.campaigns) {
    for (const adset of (campaign.ad_sets || [])) {
      if (!adset.targeting) adset.targeting = {};
      const existing = Array.isArray(adset.targeting.excluded_custom_audiences)
        ? adset.targeting.excluded_custom_audiences
        : [];
      const alreadyHas = existing.some((a) => a?.audience_id === audienceId);
      if (!alreadyHas) {
        existing.push({
          audience_id: audienceId,
          reason: "Auto-injected by sanity layer: user picked customer list but LLM didn't wire exclusion.",
        });
        adset.targeting.excluded_custom_audiences = existing;
        injected = true;
      }
    }
  }

  return { plan, injected, audienceId };
}
