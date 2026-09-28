/**
 * Special Ad Category (SAC) state resolver — pure function.
 *
 * Meta requires advertisers in 4 topic areas (housing, employment, credit,
 * politics, gambling) to declare the campaign as "Special Ad Category." Once
 * declared, Meta enforces:
 *   - Lookalike audiences blocked
 *   - Detailed-interest targeting pruned (categories that proxy protected
 *     classes are removed from the picker)
 *   - Demographic targeting (age, gender, ZIP) restricted or stripped
 *   - 15-mile minimum radius for HOUSING / EMPLOYMENT / CREDIT
 *   - Stricter human creative review (longer time-to-active)
 *   - CPMs typically run 30-100% above standard for the same vertical
 *
 * Why a strategist-side resolver: the strategist needs SAC state at three
 * decision points per turn:
 *   1. Archetype selection — BROAD_PLUS_RETENTION must be ineligible (depends
 *      on lookalikes, which Meta blocks). Cold + retention only.
 *   2. System prompt — LLM must articulate the restrictions to the user when
 *      surfacing the sub_niche card OR when SAC auto-applies (mandatory
 *      industries with no question). Educating before approval.
 *   3. Plan emit — `prefilled.special_ad_categories` and `constraint_regime`
 *      must be populated; otherwise plan_data ships with empty SAC array and
 *      Meta rejects the campaign at push.
 *
 * The base data lives in `playbooks/industriesMeta.js` (single source of
 * truth for industry → SAC mapping). This module wraps it into a richer state
 * the strategist can persist on `blot_decisions.sac_state` and feed into the
 * archetype selector, prompt builder, and emit composer.
 */

import { getIndustryByLabel, resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";

/**
 * Per-category restriction lists. Source of truth for what we tell users +
 * what the strategy layer enforces.
 *
 * Each entry: { code, label, restrictions: [{ scope, text }] }
 * Scopes: "audience" | "geo" | "demographics" | "creative" | "review" | "approval" | "cost"
 *
 * scope is consumed downstream — e.g. archetype selector only looks at
 * "audience" entries when deciding lookalike eligibility; geo card looks at
 * "geo" entries for radius minimums.
 */
const SAC_RESTRICTIONS = {
  // Cross-category restriction text is intentionally identical when the rule
  // is the same — that lets the dedup pass collapse duplicates when multiple
  // SAC codes apply to one campaign (e.g. Real Estate + mortgage = HOUSING +
  // CREDIT → "lookalikes blocked" appears once, not twice).
  HOUSING: {
    label: "HOUSING",
    restrictions: [
      { scope: "audience", text: "Lookalike audiences blocked. Cold targeting only." },
      { scope: "geo", text: "ZIP-code targeting blocked. Minimum 15-mile radius required for radius targeting. City, state, and DMA targeting still allowed." },
      { scope: "demographics", text: "Age locked to 18-65+ inclusive. Gender locked to all. No detailed demographics like income, parental status, or relationship status." },
      { scope: "creative", text: "Detailed-interest categories that proxy protected classes are pruned from the targeting picker." },
      { scope: "review", text: "Stricter human creative review. Time-to-active goes from minutes to hours, sometimes a day." },
      { scope: "cost", text: "CPMs typically run 30-60% above non-SAC real estate. Budget accordingly." },
    ],
  },
  EMPLOYMENT: {
    label: "EMPLOYMENT",
    restrictions: [
      { scope: "audience", text: "Lookalike audiences blocked. Cold targeting only." },
      { scope: "geo", text: "ZIP-code targeting blocked. Minimum 15-mile radius required for radius targeting. City, state, and DMA targeting still allowed." },
      { scope: "demographics", text: "Age locked to 18-65+ inclusive. Gender locked to all. No exclusion of demographic groups." },
      { scope: "creative", text: "Detailed-interest categories that proxy protected classes are pruned. Phrasing like \"young, energetic team\" triggers rejection." },
      { scope: "review", text: "Stricter human creative review. Time-to-active goes from minutes to hours, sometimes a day." },
      { scope: "cost", text: "CPMs typically run 30-50% above non-SAC employment ads." },
    ],
  },
  FINANCIAL_PRODUCTS_SERVICES: {
    label: "FINANCIAL_PRODUCTS_SERVICES",
    restrictions: [
      { scope: "audience", text: "Lookalike audiences blocked. Cold targeting only." },
      { scope: "geo", text: "Minimum 15-mile radius required for radius targeting." },
      { scope: "demographics", text: "Age locked to 18-65+ inclusive. Gender locked to all. No income or detailed demographic targeting." },
      { scope: "creative", text: "Claims about credit scores or \"guaranteed approval\" language trigger automatic rejection." },
      { scope: "review", text: "Stricter human creative review than standard finance ads." },
      { scope: "cost", text: "CPMs can run 2-3x standard finance CPMs. Budget conservatively." },
    ],
  },
  ISSUES_ELECTIONS_POLITICS: {
    label: "ISSUES_ELECTIONS_POLITICS",
    restrictions: [
      { scope: "approval", text: "Advertiser identity verification required before any ad runs — government-issued ID plus address confirmation." },
      { scope: "audience", text: "Lookalike audiences blocked. Cold targeting only." },
      { scope: "creative", text: "\"Paid for by\" disclaimer required on every ad. Blot adds this automatically once your authorized advertiser profile is set up." },
      { scope: "demographics", text: "Detailed demographic targeting restricted." },
      { scope: "review", text: "Each ad reviewed individually. Time-to-active typically 24-72 hours." },
      { scope: "cost", text: "CPMs typically run 50-100% above standard cause and nonprofit benchmarks." },
    ],
  },
  ONLINE_GAMBLING_AND_GAMING: {
    label: "ONLINE_GAMBLING_AND_GAMING",
    restrictions: [
      { scope: "approval", text: "Written permission from Meta required before delivery, plus a valid gaming license in every targeted jurisdiction." },
      { scope: "geo", text: "Country whitelist enforced. Only countries where real-money gaming is legal AND your license covers." },
      { scope: "audience", text: "Lookalike audiences blocked. Cold targeting only." },
      { scope: "demographics", text: "Age 21+ enforced in most regions. Detailed demographic targeting restricted." },
      { scope: "creative", text: "No implication of guaranteed winnings. No targeting or depiction of minors. Responsible-gaming disclaimers required in jurisdictions that mandate them (e.g. UK, several US states)." },
      { scope: "review", text: "Manual review per ad. Time-to-active typically 48-72 hours." },
      { scope: "cost", text: "CPMs vary widely by jurisdiction. Budget benchmarks not yet supported for this vertical." },
    ],
  },
};

/**
 * Plain-English single-sentence summary the LLM can lead with when first
 * surfacing SAC state to the user. Keeps the chat opener short; full list
 * comes after.
 */
const SAC_OPENERS = {
  HOUSING: "Real estate falls under Meta's HOUSING Special Ad Category — fair-housing rules apply, which changes how the campaign can target.",
  EMPLOYMENT: "Job and recruiting ads fall under Meta's EMPLOYMENT Special Ad Category — anti-discrimination rules apply, which changes targeting.",
  FINANCIAL_PRODUCTS_SERVICES: "Credit, loans, insurance, banking and investments fall under Meta's Financial Products and Services Special Ad Category — anti-discrimination rules apply, which changes targeting and creative review.",
  ISSUES_ELECTIONS_POLITICS: "Political and issue advocacy falls under Meta's POLITICS Special Ad Category — advertiser verification and disclaimers apply.",
  ONLINE_GAMBLING_AND_GAMING: "Real-money gambling falls under Meta's GAMBLING Special Ad Category — written Meta permission and a gaming license per jurisdiction apply.",
};

/**
 * Resolve SAC state from industry + sub_niche choice.
 *
 * @param {string|null} industryLabel — `business_profiles.industry` (e.g. "Real Estate")
 * @param {string|null} subNicheChoice — working_draft.user_inputs.sub_niche_choice
 * @returns {{
 *   regime: "STANDARD" | "SPECIAL_AD_CATEGORY",
 *   categories: string[],
 *   requires_sub_niche: boolean,
 *   sub_niche_pending: boolean,
 *   restrictions: Array<{ scope: string, text: string }>,
 *   openers: string[],
 *   industry_label: string | null,
 *   industry_record: Object | null,
 * }}
 */
export function resolveSac(industryLabel, subNicheChoice = null) {
  const industry = industryLabel ? getIndustryByLabel(industryLabel) : null;
  const requiresSubNiche = !!industry?.subNiche;
  const subNichePending = requiresSubNiche && !subNicheChoice;

  // Until the user answers a required sub-niche, we can't resolve final SAC —
  // but we CAN compute the BASE SAC from the industry's metaSpecialCategory
  // (e.g. Real Estate is HOUSING regardless of sub-niche; the sub-niche only
  // ADDS CREDIT for mortgages). This means even mid-gather we know whether
  // SAC will apply to the campaign and can warn the user.
  const baseCategories = industry?.metaSpecialCategory ? [industry.metaSpecialCategory] : [];
  const finalCategories = subNichePending
    ? baseCategories  // partial — final answer awaits sub-niche
    : (resolveMetaSpecialCategories(industryLabel, subNicheChoice) || []);

  const regime = finalCategories.length > 0 ? "SPECIAL_AD_CATEGORY" : "STANDARD";

  // Aggregate restrictions across all applicable categories. Dedup by scope+text
  // so multi-SAC campaigns (Real Estate + CREDIT) don't list the same rule twice.
  const seen = new Set();
  const restrictions = [];
  for (const code of finalCategories) {
    const entry = SAC_RESTRICTIONS[code];
    if (!entry) continue;
    for (const r of entry.restrictions) {
      const key = `${r.scope}::${r.text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      restrictions.push({ ...r, category: code });
    }
  }

  const openers = finalCategories
    .map((code) => SAC_OPENERS[code])
    .filter(Boolean);

  // Potential SAC — what COULD apply depending on the sub-niche answer.
  // Computed when sub_niche is pending and at least one sub-niche option
  // triggers a SAC. Drives the "if you pick X / if you pick Y" education
  // in the LLM's chat_reasoning when surfacing the sub_niche card for
  // industries with NO base SAC (Finance, Legal, Automotive Services,
  // Mobile Apps & Games, Nonprofit). Without this, regime stays
  // "STANDARD" until the user picks and the LLM is given no SAC context
  // to warn from — Blot stays silent on restrictions the user hasn't
  // committed to yet.
  //
  // Shape: { question, paths: [{ option_id, option_label, categories,
  //   restrictions: [{scope, text, category}] }] }
  // Paths include BOTH SAC-triggering options AND no-SAC options so the
  // LLM can walk through the full decision tree honestly.
  const potentialSac = (() => {
    if (!subNichePending || !industry?.subNiche) return null;
    const options = industry.subNiche.options || [];
    let anyTriggers = false;
    const paths = options.map((option) => {
      const triggers = option.triggers || [];
      if (triggers.length > 0) anyTriggers = true;
      // Aggregate restrictions across all triggered categories for this
      // option (e.g. mortgage_financing triggers CREDIT alone here;
      // Real Estate's HOUSING is already in baseCategories above).
      const optSeen = new Set();
      const optRestrictions = [];
      for (const code of triggers) {
        const entry = SAC_RESTRICTIONS[code];
        if (!entry) continue;
        for (const r of entry.restrictions) {
          const key = `${r.scope}::${r.text}`;
          if (optSeen.has(key)) continue;
          optSeen.add(key);
          optRestrictions.push({ ...r, category: code });
        }
      }
      return {
        option_id: option.id,
        option_label: option.label,
        categories: triggers,
        restrictions: optRestrictions,
      };
    });
    // Only surface potential SAC when SOME option would trigger SAC —
    // if all options resolve to no-SAC, there's nothing to warn about
    // (the sub-niche is just metadata, not a compliance pivot).
    if (!anyTriggers) return null;
    return {
      question: industry.subNiche.question,
      paths,
    };
  })();

  return {
    regime,
    categories: finalCategories,
    requires_sub_niche: requiresSubNiche,
    sub_niche_pending: subNichePending,
    restrictions,
    openers,
    industry_label: industryLabel || null,
    industry_record: industry || null,
    potential_sac: potentialSac,
  };
}

/**
 * Filter restrictions by scope. Used by archetype selector (audience),
 * geo card (geo), creative review (creative), etc.
 *
 * @param {{restrictions: Array<{scope: string, text: string}>}} sacState
 * @param {string} scope
 * @returns {Array<{scope: string, text: string, category: string}>}
 */
export function restrictionsByScope(sacState, scope) {
  if (!sacState?.restrictions) return [];
  return sacState.restrictions.filter((r) => r.scope === scope);
}

/**
 * Convenience boolean: does Meta's SAC machinery apply to this campaign?
 * Used to gate archetype eligibility, audience strategy, etc.
 */
export function isSacActive(sacState) {
  return sacState?.regime === "SPECIAL_AD_CATEGORY" && (sacState.categories?.length || 0) > 0;
}
