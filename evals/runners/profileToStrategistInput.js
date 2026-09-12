/**
 * An eval profile, in the shape the real strategist takes.
 *
 * ## ⚠️ THIS IS WHAT THE PLAN RUNNER WAS MISSING, AND WHY IT GRADED NOTHING
 *
 * `runPlanEval` used to build its "plan output" from the profile itself — the profile's
 * declared intent, and `profile.expected_angles`, which are HAND-WRITTEN in the profile
 * JSON. So every check compared the fixture to itself, every run passed, and the suite
 * reported green while the plan pipeline was never invoked. Its own header named the
 * unblock: "when a plan-generation entrypoint becomes directly invokable without DB
 * writes, swap that in here."
 *
 * That entrypoint exists and is already used by the strategist's own T1 harness:
 * `runAdaptiveStrategist({ builderInput, contextSnapshot, economics, statedIntent })`
 * needs no database and no conversation. All that was missing was the adapter between
 * the two fixture vocabularies, which is this file.
 *
 * ⚠️ IT TRANSLATES, IT NEVER INVENTS. Anything the profile does not carry stays null:
 * a snapshot filled in with plausible defaults would make the strategist look better
 * than it is against a business nobody described.
 */

/** The eval profile's business block, in the strategist's contextSnapshot shape. */
export function contextSnapshotFromProfile(profile) {
  const b = profile?.business || {};
  const p = profile?.product || null;
  const brand = profile?.brand_context || {};

  return {
    business: {
      name: b.name || null,
      industry: b.industry || null,
      brand_kit: {
        voice: brand.brand_voice_examples?.join(" / ") || null,
        value_props: brand.use_cases || [],
        target_audience: b.target_audience || null,
        pain_points: brand.pain_points || [],
      },
      business_description: b.business_description || null,
      products: p
        ? [{
          id: p.id,
          name: p.name,
          price_cents: p.aov_cents ?? null,
          margin_pct: p.margin_pct ?? null,
          product_type: p.type ?? null,
        }]
        : [],
      aov_cents: p?.aov_cents ?? null,
      margin_pct: p?.margin_pct ?? null,
      /**
       * ⚠️ NO COHORT UNLESS THE PROFILE SAYS SO. `has_cohort` decides whether the
       * strategist may propose a retention arm, and defaulting it true would grade a
       * structure choice the business could not actually run.
       */
      has_cohort: Boolean(profile?.cohort),
      cohort: profile?.cohort || null,
    },
    meta: {
      connected: Boolean(profile?.meta?.connected ?? profile?.snapshot),
      ad_account_id: profile?.meta?.ad_account_id || null,
      pixel_id: profile?.meta?.pixel_id || null,
      pixels: profile?.meta?.pixels || [],
    },
  };
}

/** The profile's declared intent, in the shape buildAdaptiveStrategistInput reads. */
export function workingDraftFromProfile(profile) {
  const intent = profile?.intent || {};
  const p = profile?.product || null;
  return {
    user_inputs: {
      product_id_choice: p?.id || null,
      budget_intent: {
        amount_cents: intent.planned_daily_budget_cents ?? null,
        period: "daily",
        duration_days: intent.planned_duration_days ?? 14,
      },
      geo_intent: {
        country: intent.planned_geo?.countries?.[0] || "US",
        states: intent.planned_geo?.states || [],
      },
      customer_list_choice: profile?.cohort ? "cohort" : "cold_prospecting",
      pixel_id_choice: profile?.meta?.pixel_id || null,
    },
  };
}

/**
 * What the owner ASKED for, when the profile says.
 *
 * ⚠️ null WHEN NOTHING WAS ASKED, and the difference is graded. A stated objective the
 * strategist must honour-but-advise is a different test from one it chooses freely, and
 * passing the profile's `objective` as though the owner had demanded it would turn every
 * fixture into the first case.
 */
export function statedIntentFromProfile(profile) {
  const asked = profile?.intent?.owner_asked_for;
  if (!asked) return null;
  return { objective: asked.objective || null, why: asked.why || null };
}

export function strategistInputFromProfile(profile) {
  return {
    contextSnapshot: contextSnapshotFromProfile(profile),
    workingDraft: workingDraftFromProfile(profile),
    statedIntent: statedIntentFromProfile(profile),
  };
}
