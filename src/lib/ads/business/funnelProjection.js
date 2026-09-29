/**
 * A category cost-per-result projection from the funnel estimator (CPM × CTR × CVR).
 *
 * Searched first: CPM, CTR and CVR synthesized from benchmark pages fetched for this
 * segment, each citing the page it came from. Only when the search can't back all three
 * does it fall back to the model's memory, and `basis` says which one priced it, so a
 * remembered number is never quoted as a searched one. Both share a 7-day cache, so chat
 * and the plan quote the same number for the same bucket. The funnel keys on the ADVERTISED PRICE: a $35 product in a $105
 * basket still converts like a $35 product. Sizing uses the midpoint of the range,
 * the same policy as the plan's budget cascade. Returns null when the inputs are too
 * thin to estimate from.
 */
import { funnelEstimator } from "@/lib/ai/agents/strategist/funnelEstimator";
import { projectCpaRangeFromFunnel, recommendedLearningDailyCents, spreadRange } from "./mathHelpers";
import { normalizeProductType } from "@/constants/productTypes";
import { enrichSourcesWithUrls } from "./benchmarkSourceUrls";
import { funnelEstimatorGrounded } from "@/lib/ai/agents/strategist/funnelEstimatorGrounded";
import { METRIC_FIELDS, metricsForEvent } from "@/lib/ai/agents/strategist/funnelEstimateCache";

const CONFIDENCE_RANK = { high: 3, moderate: 2, low: 1 };

const linked = (sources, basis) => (basis === "recalled" ? (sources || []).map(({ url: _url, ...s }) => s) : enrichSourcesWithUrls(sources));

/** Every metric this event's cost is built from came back. */
const complete = (e, metrics = metricsForEvent(null)) => Boolean(e && !e.declined && metrics.every((m) => e[METRIC_FIELDS[m]]));

/** The sites a searched estimate cites, by host: every citation it keeps is a page it fetched. */
function publishers(estimate) {
  const hosts = Object.values(METRIC_FIELDS).flatMap((k) => (estimate?.[k]?.sources || []).map((s) => {
    try { return new URL(s.url).host.replace(/^www\./, ""); } catch { return null; }
  }));
  return [...new Set(hosts.filter(Boolean))];
}

/** Events whose rate is priced only from a page that reports it, never from memory. */
const SEARCHED_ONLY = new Set(["POST_ENGAGEMENT"]);

/** `progress` gets the lookup's own checklist row: started, then what it found and from whom. */
async function searchedThenRecalled(args, progress = null) {
  progress?.start?.();
  const metrics = metricsForEvent(args?.intent?.planned_optimization_event);
  const searched = await funnelEstimatorGrounded(args).catch(() => null);
  if (complete(searched, metrics)) {
    progress?.done?.({ basis: "searched", publishers: publishers(searched) });
    return { ...searched, basis: "searched" };
  }
  // ⚠️ NO MEMORY FOR A RATE NOBODY PUBLISHES. Meta's post engagement rate has no published
  // benchmark, so a recalled one is invented (live 2026-09-28 it came back as a CTR times 2 to 5).
  // Unfound, the campaign goes unpriced and Blot says so, rather than quoting a made-up cost.
  if (SEARCHED_ONLY.has(args?.intent?.planned_optimization_event)) {
    progress?.done?.({ basis: null });
    return null;
  }
  const recalled = await funnelEstimator({ ...args, metrics });
  progress?.done?.({ basis: recalled && !recalled.declined ? "recalled" : null });
  return recalled ? { ...recalled, basis: "recalled" } : recalled;
}
// Traffic's result is a landing page view, so its "conversion" is a page that loads per link click.
// Awareness and engagement are priced from CPM and a rate of their own (metricsForEvent).
const OPTIMIZATION_EVENT = {
  OUTCOME_SALES: "PURCHASE", OUTCOME_LEADS: "LEAD", OUTCOME_TRAFFIC: "LANDING_PAGE_VIEWS",
  OUTCOME_AWARENESS: "REACH", OUTCOME_ENGAGEMENT: "POST_ENGAGEMENT",
};

/**
 * Awareness and engagement cost, from CPM and one rate, as a range whose low end pairs the best of
 * both inputs and whose high end the worst.
 *   REACH            cost per 1,000 people reached = CPM x frequency
 *   POST_ENGAGEMENT  cost per engagement = CPM / (engagements per 1,000 impressions) = CPM / (10 x rate%)
 */
function attentionRange(event, e) {
  const cpm = e.cpm_cents;
  const reach = event === "REACH";
  const rate = reach ? e.frequency : e.engagement_rate_pct;
  const mid = reach ? cpm.mid * rate.mid : rate.mid > 0 ? cpm.mid / (10 * rate.mid) : null;
  // Frequency raises the cost of reaching 1,000 people; a higher engagement rate lowers the cost of one.
  const range = spreadRange(mid, [{ ...cpm, rises: true }, { ...rate, rises: reach }]);
  return range?.low > 0 && range.mid > 0 && range.high > 0 ? range : null;
}

export async function buildFunnelProjection({
  industry, productType, productName = null, priceCents = null, aovCents = null, marginPct = null,
  audienceRole = "cold", country = "US", metaObjective, brandRecognition = "unknown",
  estimate: estimateFn = searchedThenRecalled, progress = null,
}) {
  const type = productType ? normalizeProductType(productType) : null;
  // What the product is and costs shapes a conversion rate, never what it costs to reach or engage
  // someone, so an attention campaign is priced without them (live 2026-09-28 an awareness plan
  // went unpriced because the owner skipped the product questions).
  const attention = ["OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"].includes(metaObjective);
  if (!industry || (!attention && (!type || (!priceCents && !aovCents)))) return null;

  const estimate = await estimateFn({
    product: {
      industry, type, name: productName || null,
      price_cents: priceCents ?? null,
      aov_cents: priceCents ?? aovCents ?? null,
      margin_pct: marginPct ?? null,
      landing_url: null,
    },
    intent: {
      planned_audience_role: audienceRole,
      planned_geo: { countries: [country], regions: [], radius_miles: null },
      // A lead campaign's conversion rate is a signup's, not a purchase's. Left unnamed, a free
      // trial signup was priced as a paid sale and came out dearer than the sale it leads to.
      planned_optimization_event: OPTIMIZATION_EVENT[metaObjective] || null,
      current_iso_date: new Date().toISOString().slice(0, 10),
      planned_daily_budget_cents: null,
    },
    brand: { recognition_signal: brandRecognition, domain_age_days: "unknown", has_social_presence: "unknown" },
    customer: {},
    pixel: { event_count_lifetime: null, days_since_last_event: null },
  }, progress);
  const event = OPTIMIZATION_EVENT[metaObjective] || null;
  const metrics = metricsForEvent(event);
  if (!complete(estimate, metrics)) return null;
  const weakest = (fields) => fields.map((f) => estimate[f].confidence)
    .reduce((acc, c) => ((CONFIDENCE_RANK[c] || 0) < (CONFIDENCE_RANK[acc] || 0) ? c : acc), "high");

  if (event === "REACH" || event === "POST_ENGAGEMENT") {
    const range = attentionRange(event, estimate);
    if (!range) return null;
    const rateField = event === "REACH" ? "frequency" : "engagement_rate_pct";
    return {
      projected_cpa_cents: range.mid,
      cpm_cents: estimate.cpm_cents.mid ?? null,
      // Learning is counted in optimization events, and these objectives' results are cheap and
      // plentiful, so there is no learning-floor budget to recommend from this cost.
      recommended_daily_cents: null,
      range,
      confidence: weakest(["cpm_cents", rateField]),
      basis: estimate.basis || null,
      sources: {
        cpm: linked(estimate.cpm_cents.sources, estimate.basis),
        [event === "REACH" ? "frequency" : "engagement"]: linked(estimate[rateField].sources, estimate.basis),
      },
      reasoning: estimate.reasoning,
      caveats: estimate.caveats || [],
      cache_source: estimate.source,
      inputs_used: { industry, product_type: type, audience_role: audienceRole, country },
    };
  }

  const range = projectCpaRangeFromFunnel({
    cpmLowCents: estimate.cpm_cents.low,
    cpmMidCents: estimate.cpm_cents.mid,
    cpmHighCents: estimate.cpm_cents.high,
    ctrPct: estimate.ctr_pct.mid,
    cvrPct: estimate.cvr_pct.mid,
    ctrRange: estimate.ctr_pct,
    cvrRange: estimate.cvr_pct,
  });
  if (!range) return null;

  // A chain is only as strong as its weakest metric.
  const confidence = [estimate.cpm_cents, estimate.ctr_pct, estimate.cvr_pct]
    .map((m) => m.confidence)
    .reduce((acc, c) => ((CONFIDENCE_RANK[c] || 0) < (CONFIDENCE_RANK[acc] || 0) ? c : acc), "high");

  return {
    projected_cpa_cents: range.mid,
    // What 1,000 views cost, so a test can be sized by how soon each ad is seen, not only by results.
    cpm_cents: estimate.cpm_cents.mid ?? null,
    recommended_daily_cents: recommendedLearningDailyCents(range.mid),
    range,
    confidence,
    basis: estimate.basis || null,
    // A searched source keeps the page it was checked against. A remembered one carries no
    // link: the publisher's generic page (WordStream's was a 2017 article under a "2025"
    // citation) would imply a check that never happened.
    sources: {
      cpm: linked(estimate.cpm_cents.sources, estimate.basis),
      ctr: linked(estimate.ctr_pct.sources, estimate.basis),
      cvr: linked(estimate.cvr_pct.sources, estimate.basis),
    },
    reasoning: estimate.reasoning,
    caveats: estimate.caveats || [],
    cache_source: estimate.source,
    inputs_used: { industry, product_type: type, audience_role: audienceRole, country },
  };
}
