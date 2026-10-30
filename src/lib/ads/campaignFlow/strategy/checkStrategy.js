/**
 * What is wrong with a proposed strategy, in two kinds.
 *
 * ERRORS are claims the research cannot back or ads the build cannot make: a finding
 * cited to a page that never loaded, an image id nobody shared. The strategy is not
 * recorded until they are fixed, because a blueprint resting on them is false.
 * WARNINGS are real tradeoffs the owner must hear (a budget under the learning floor,
 * a test too small to plan on). They never stop anything. Whether the test can make the
 * call it promises is checkTestPlan's, and the ads' words are checkCopy's. Pure.
 */
import { checkTestPlan } from "./checkTestPlan";
import { discountIsDerivable } from "@/lib/ads/business/discountImpact";
import { wrongPrices, repeatedLines } from "./checkCopy";
import { checkAdCopy } from "./checkAdCopy";
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { needsPageLink } from "@/lib/ads/plan/pageLinkRule";
import { optimizationEventOptions } from "@/lib/ads/plan/resolveOptimization";
import { TARGETING_RESTRICTED } from "@/lib/ads/business/specialAdCategories";

const HAS_SOURCE = {
  product: (s) => Boolean(s.product?.found),
  brand: (s) => Boolean(s.brand?.found),
  page: (s) => Boolean(s.page?.read || s.page?.site_copy?.length),
  account: (s) => Boolean(s.account?.meta?.connected && (s.account.past?.count > 0 || s.account.pixel?.state === "read")),
  economics: (s) => Boolean(s.economics?.priced),
  history: (s) => Boolean(s.history?.campaign_count > 0),
  creatives: (s) => Boolean(s.creatives?.shared?.length || s.creatives?.references?.length),
  owner: () => true,
};

const TRADEOFFS = {
  budget_below_learning_floor: "At the goal cost the budget is under the 50 results a week Meta uses to finish learning, so it keeps delivering but costs swing more and settle slower.",
  projected_cost_above_break_even: "The expected cost per result is above break-even, so the test has to bring it down before more budget pays off.",
  lead_value_unknown: "A lead isn't a paying customer. Without knowing how many leads become customers, cost per lead can't be judged against the profit on a sale, so there is no cost at which to scale or pause yet.",
  offer_cost_unconfirmed: "Break-even after the offer rests on a margin cost nobody has confirmed.",
  page_link_required: "The ads send people to a page and the product has no link yet, so Meta won't launch the campaign until one is added to the product.",
  instant_form_without_page: "The product has no page link, so leads go to an Instant Form: a short form that opens inside Facebook or Instagram with their name and email already filled in. It usually brings more leads for less, and they arrive as contact details to follow up rather than visits to the site. A page link would send them to the site instead.",
};

/** The same tradeoffs when the cost is a category benchmark: a gap for the test to measure and close, not a result. */
const BENCHMARK_TRADEOFFS = {
  budget_below_learning_floor: "At the benchmark cost the budget is under what Meta needs to finish learning, so early costs will swing. The real cost the test finds decides how far off that is.",
  projected_cost_above_break_even: "The benchmark cost per result is above break-even. That is the gap the test has to close, and only real costs show how big it is. Creative, audience and the landing page are how it comes down.",
};

/**
 * The industry's own categories are a legal floor, and the restricted three rule out what
 * Meta will not run under them. A strategy recorded before the field existed has none.
 */
function categoryErrors(strategy, brand) {
  const declared = strategy.special_ad_categories;
  if (!Array.isArray(declared)) return [];
  const errors = (brand?.special_ad_categories?.industry_required || [])
    .filter((c) => !declared.includes(c))
    .map((c) => `The industry requires Meta's ${c} category on every campaign. Add it to special_ad_categories.`);
  if (!declared.some((c) => TARGETING_RESTRICTED.includes(c))) return errors;
  if (strategy.audience?.mode === "interest_bound") errors.push("Under this special ad category Meta allows no detailed interest targeting. Use advantage_plus.");
  if (strategy.geo?.scope === "local" && strategy.geo.radius_miles != null && strategy.geo.radius_miles < 15) errors.push("Under this special ad category Meta needs a radius of at least 15 miles.");
  return errors;
}

/** The event has to be one Meta takes for this objective. A strategy recorded before the field existed has none. */
function eventErrors(strategy) {
  const event = strategy.optimization_event;
  if (!event) return [];
  const legal = optimizationEventOptions(strategy.objective);
  if (!legal.includes(event)) return [`${event} is not an event a ${strategy.objective} campaign can optimize for. Use one of ${legal.join(", ")}.`];
  if (strategy.lead_destination === "INSTANT_FORM" && event !== "LEAD") return ["An Instant Form records leads inside Meta, so its event is LEAD."];
  return [];
}

/** A customer list the strategy names has to be one research found and Meta can reach. */
function structureErrors(structure, customers) {
  if (!structure) return [];
  const list = structure.customer_list_id ? (customers?.lists || []).find((l) => l.id === structure.customer_list_id) : null;
  if (structure.customer_list_id && !list) return [`customer_list_id ${structure.customer_list_id} is not one of their lists in META ACCOUNT. Use an id from there, or null.`];
  if (list && !list.reachable) return [`${list.name} has no Meta audience yet, so it can't be excluded or targeted. Set customer_list_id to null.`];
  if (structure.retention_ad_set && !list) return ["A retention ad set targets a customer list, so it needs customer_list_id."];
  return [];
}

/**
 * The strategy without findings cited to a part of the research that holds nothing, when at least
 * one finding is left. Pure.
 *
 * ⚠️ REMOVED, NOT SENT BACK. "Remove it" was already an accepted fix, and in most builds the one
 * flagged was true and about the absence itself ("no past campaigns, so this is priced on
 * benchmarks", cited to history). Each one sent the whole strategy back for a 40-60s Opus rewrite
 * of everything else that had passed. The handoff still says what Blot had to assume.
 */
export function withSourcedFindings(strategy, sections) {
  const s = sections || {};
  const kept = (strategy.findings || []).filter((f) => HAS_SOURCE[f.source]?.(s));
  if (!kept.length || kept.length === strategy.findings.length) return strategy;
  console.warn("[checkStrategy] dropped unsourced findings:", strategy.findings.filter((f) => !kept.includes(f)).map((f) => `${f.source}: ${f.claim}`));
  return { ...strategy, findings: kept };
}

/**
 * @param {string|null} offer            the offer the owner agreed, as its text
 * @param {string} typed                  everything the owner typed, for the figures check
 * @param {string|null} pageUrl           the product's page link as it stands now
 * @param {string|null} ownerDestination  where the owner said leads go, if they did
 */
export function checkStrategy({ strategy, sections, math, priced, pageUrl = null, ownerDestination = null, offer = null, typed = "", hasStreetAddress = null }) {
  const s = sections || {};
  const errors = [];
  const warnings = [];

  for (const f of strategy.findings) {
    if (!HAS_SOURCE[f.source]?.(s)) errors.push(`"${f.claim}" is cited to ${f.source}, but the research has nothing from ${f.source}. Remove it or cite what you actually have.`);
  }

  // The copy is Blot's, written this turn, so every check on words that will run is here.
  // The pictures are not: each ad's source is what the owner said at the images step, which
  // verifyImageChoices already held to the pictures they really shared.
  // A line shared across a v2 set is the concept writer's call (it may be testing the picture alone).
  const v2 = strategy.ads.some(isV2);
  errors.push(...wrongPrices(strategy, s.product), ...(v2 ? [] : repeatedLines(strategy)), ...checkAdCopy(strategy.ads, { sections: s }, { offer, typed }));

  errors.push(...structureErrors(strategy.structure, s.account?.customers), ...eventErrors(strategy), ...categoryErrors(strategy, s.brand));

  const g = strategy.geo;
  if (g.scope === "city" && !g.cities.length) errors.push("A city campaign needs its cities.");
  /**
   * ⚠️ A RADIUS NEEDS A STREET ADDRESS, AND THE BUILD WOULD FAIL AFTER THE OWNER AGREED (dogfood
   * 2026-10-29, Harbor). Local with nothing on file reached build_campaign, which cannot target a
   * radius from no point, so nothing was built. Caught here, where Blot can still change it.
   */
  if (g.scope === "local" && hasStreetAddress === false) {
    errors.push("A local radius needs the business's street address located on a map, and there isn't one on file. Use scope city with the city or cities they serve, from [RESEARCH] or what they said, or ask them for the street address first.");
  }
  if (g.scope === "regional" && !g.states.length) errors.push("A regional campaign needs its states.");
  if (g.scope === "international" && !g.countries.length) errors.push("An international campaign needs its countries.");

  // Leads with no page can only go to a form. A campaign that needs a page is the owner's to
  // fix by adding the link, so that one is a tradeoff to say, not an error.
  if (!pageUrl && strategy.objective === "LEADS" && strategy.lead_destination === "WEBSITE" && ownerDestination !== "WEBSITE") {
    errors.push("The product has no page link, so leads can't go to a website. lead_destination is INSTANT_FORM unless the owner asks for their site.");
  }

  // The audience has to be the one that gets built. Interests under Advantage+ are a
  // starting point Meta delivers past, so a strategy that names them there describes a
  // narrowing the campaign never has.
  const audience = strategy.audience;
  if (audience?.mode === "interest_bound" && !audience.interests?.length) {
    errors.push("The audience is interest_bound but names no interests. Name the interests delivery stays inside, or use advantage_plus.");
  }
  if (audience?.mode === "advantage_plus" && audience.interests?.length) {
    errors.push(`The audience is advantage_plus, so ${audience.interests.join(", ")} would not be sent and Meta would deliver past them anyway. Drop them, or use interest_bound to hold delivery inside them.`);
  }

  const pin = strategy.offer?.applies_to_ad_index;
  if (pin != null && pin >= strategy.ads.length) errors.push(`The offer is pinned to ad index ${pin}, but there are only ${strategy.ads.length} ads.`);

  const strategyByAngle = new Map();
  for (const ad of strategy.ads) {
    const angle = ad.angle.trim().toLowerCase();
    // A v2 ad carries no motivation tag (ideaSchema), and two missing tags are not one motivation.
    const other = ad.angle_strategy ? [...strategyByAngle.entries()].find(([a, st]) => a !== angle && st === ad.angle_strategy) : null;
    if (other) warnings.push({ code: "duplicate_motivation", say: `"${ad.angle}" and "${other[0]}" attack the same motivation, so they may test one idea twice.` });
    strategyByAngle.set(angle, ad.angle_strategy);
  }

  const benchmark = priced?.projected?.source === "category_research";
  const flag = (code, when) => { if (when) warnings.push({ code, say: (benchmark && BENCHMARK_TRADEOFFS[code]) || TRADEOFFS[code] }); };
  flag("budget_below_learning_floor", math.budget_verdict_at_goal && math.budget_verdict_at_goal !== "adequate");
  flag("projected_cost_above_break_even", math.projected_cost_cents > 0 && math.break_even_per_result_cents > 0 && math.projected_cost_cents > math.break_even_per_result_cents);
  flag("lead_value_unknown", strategy.objective === "LEADS" && !(strategy.close_rate_pct > 0) && !(strategy.lead_value_cents > 0));
  /**
   * ⚠️ NOT FOR MONEY OFF. "Break-even after the offer rests on a margin cost nobody has
   * confirmed" is true of a bundle or a guarantee and false of "20% off", whose cost is
   * worked out from the price and the margin. Warning about it there taught the owner to
   * ignore the one warning that matters on the offers where it IS a judgment.
   */
  flag("offer_cost_unconfirmed",
    strategy.offer && strategy.offer.margin_impact_pct_points == null
    && strategy.offer.type !== "lead_magnet" && !discountIsDerivable(strategy.offer));
  flag("page_link_required", !pageUrl && needsPageLink(strategy.objective, strategy.lead_destination));
  flag("instant_form_without_page", !pageUrl && strategy.objective === "LEADS" && strategy.lead_destination === "INSTANT_FORM" && ownerDestination !== "INSTANT_FORM");

  const plan = checkTestPlan({ strategy, math });
  return { errors: [...errors, ...plan.errors], warnings: [...warnings, ...plan.warnings] };
}
