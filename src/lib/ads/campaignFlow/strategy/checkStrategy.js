/**
 * What is wrong with a proposed strategy, in two kinds.
 *
 * ERRORS are claims the research cannot back or ads the build cannot make: a finding
 * cited to a page that never loaded, an image id nobody shared. The strategy is not
 * recorded until they are fixed, because a blueprint resting on them is false.
 * WARNINGS are real tradeoffs the owner must hear (a budget under the learning floor,
 * ads too thin to read one by one). They never stop anything. Pure.
 */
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

const FINISHED = new Set(["finished_ad", "video_ad"]);

const TRADEOFFS = {
  budget_below_learning_floor: "The budget is below what it takes for Meta to finish learning, so results stay volatile for the whole test.",
  test_ends_before_learning_finishes: "The test ends before Meta can finish learning.",
  projected_cost_above_break_even: "The projected cost per result is above break-even, so each result loses money at this projection.",
  lead_value_unknown: "A lead isn't a paying customer. Without knowing how many leads become customers, cost per lead can't be judged against the profit on a sale, so there is no cost at which to scale or pause yet.",
  offer_cost_unconfirmed: "Break-even after the offer rests on a margin cost nobody has confirmed.",
};

/** The same tradeoffs when the cost is a category benchmark: a gap for the test to measure and close, not a result. */
const BENCHMARK_TRADEOFFS = {
  budget_below_learning_floor: "At the benchmark cost the budget is under what Meta needs to finish learning, so early costs will swing. The real cost the test finds decides how far off that is.",
  projected_cost_above_break_even: "The benchmark cost per result is above break-even. That is the gap the test has to close, and only real costs show how big it is. Creative, audience and the landing page are how it comes down.",
};

/** Too few results per ad, with what would fix it: fewer ads over the same days, or the days these ads need. */
function thinAdsSay(strategy, math) {
  const min = math.min_results_per_ad || 25;
  const count = strategy.ads.length;
  const fewer = Object.entries(math.results_per_ad_by_ad_count || {})
    .map(([n, per]) => [Number(n), per]).filter(([n, per]) => n > 1 && n < count && per >= min).sort((a, b) => b[0] - a[0])[0];
  const fixes = [
    fewer ? `${fewer[0]} ads over the same ${strategy.duration_days} days would give each ${fewer[1]}` : null,
    math.days_until_each_ad_readable <= 45 ? `these ${count} ads would need ${math.days_until_each_ad_readable} days` : null,
  ].filter(Boolean);
  const said = `Each ad gets about ${math.results_per_ad} results over ${strategy.duration_days} days, short of the ${min} it takes to pick a winner, so the read is directional.`;
  return fixes.length ? `${said} ${fixes.join(", or ")}.` : `${said} No ad count or length within six weeks reaches ${min} at this budget, so read the angles together.`;
}

const MONTHLY_PRICE = /\$(\d[\d,]*(?:\.\d{2})?)\s*(?:\/\s*mo(?:nth)?\b|a month|per month)/gi;

/** A monthly price in the copy that isn't the subscription's price. */
function wrongPrices(strategy, product) {
  const price = product?.type === "subscription" ? Number(String(product.price_display || "").replace(/[^\d.]/g, "")) : null;
  if (!(price > 0)) return [];
  return strategy.ads.flatMap((ad, i) => [...`${ad.hook} ${ad.primary_text} ${ad.headline}`.matchAll(MONTHLY_PRICE)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((said) => said !== price)
    .map((said) => `Ad ${i + 1}'s copy says $${said} a month, but ${product.title || "the product"} is ${product.price_display} a month. Use that price or leave the price out.`));
}

export function checkStrategy({ strategy, sections, math, priced }) {
  const s = sections || {};
  const errors = [];
  const warnings = [];

  for (const f of strategy.findings) {
    if (!HAS_SOURCE[f.source]?.(s)) errors.push(`"${f.claim}" is cited to ${f.source}, but the research has nothing from ${f.source}. Remove it or cite what you actually have.`);
  }

  const shared = new Map((s.creatives?.shared || []).map((c) => [c.asset_id, c]));
  const researchRefs = s.creatives?.references?.length || 0;
  const runAsIs = new Map();
  strategy.ads.forEach((ad, i) => {
    const image = ad.asset_id ? shared.get(ad.asset_id) : null;
    if (ad.asset_id && !image) errors.push(`Ad ${i + 1} uses asset ${ad.asset_id}, which the owner never shared in this conversation.`);
    if (ad.creative_source === "owner_asset" && ad.asset_id) {
      if (runAsIs.has(ad.asset_id)) errors.push(`Ad ${i + 1} runs asset ${ad.asset_id} as it is, and so does Ad ${runAsIs.get(ad.asset_id) + 1}. One image runs as one ad.`);
      else runAsIs.set(ad.asset_id, i);
    }
    if (ad.creative_source === "owner_asset" && !ad.asset_id) errors.push(`Ad ${i + 1} runs the owner's image but names no asset_id.`);
    if (ad.creative_source === "owner_asset" && image && !FINISHED.has(image.kind) && !ad.from_owner) errors.push(`Ad ${i + 1} would run asset ${ad.asset_id} as it is, but it is a ${image.kind}, not a finished ad. Run it as it is only when the owner asked (from_owner); otherwise make an ad from it with owner_reference.`);
    if (ad.creative_source === "owner_reference" && !ad.asset_id && !researchRefs) errors.push(`Ad ${i + 1} copies a Research ad, but none was shared. Name the asset_id or generate it.`);
  });

  const g = strategy.geo;
  if (g.scope === "city" && !g.cities.length) errors.push("A city campaign needs its cities.");
  if (g.scope === "regional" && !g.states.length) errors.push("A regional campaign needs its states.");
  if (g.scope === "international" && !g.countries.length) errors.push("An international campaign needs its countries.");
  errors.push(...[...new Set(wrongPrices(strategy, s.product))]);

  const pin = strategy.offer?.applies_to_ad_index;
  if (pin != null && pin >= strategy.ads.length) errors.push(`The offer is pinned to ad index ${pin}, but there are only ${strategy.ads.length} ads.`);

  const strategyByAngle = new Map();
  for (const ad of strategy.ads) {
    const angle = ad.angle.trim().toLowerCase();
    const other = [...strategyByAngle.entries()].find(([a, st]) => a !== angle && st === ad.angle_strategy);
    if (other) warnings.push({ code: "duplicate_motivation", say: `"${ad.angle}" and "${other[0]}" attack the same motivation, so they may test one idea twice.` });
    strategyByAngle.set(angle, ad.angle_strategy);
  }

  const benchmark = priced?.projected?.source === "category_research";
  const flag = (code, when) => { if (when) warnings.push({ code, say: (benchmark && BENCHMARK_TRADEOFFS[code]) || TRADEOFFS[code] }); };
  flag("budget_below_learning_floor", priced?.budget_verdict && priced.budget_verdict !== "adequate");
  if (math.each_ad_readable === false) warnings.push({ code: "ads_too_thin_to_read_individually", say: thinAdsSay(strategy, math) });
  flag("test_ends_before_learning_finishes", math.learning_days > strategy.duration_days);
  flag("projected_cost_above_break_even", math.projected_cost_cents > 0 && math.break_even_per_result_cents > 0 && math.projected_cost_cents > math.break_even_per_result_cents);
  flag("lead_value_unknown", strategy.objective === "LEADS" && !(strategy.close_rate_pct > 0) && !(strategy.lead_value_cents > 0));
  flag("offer_cost_unconfirmed", strategy.offer && strategy.offer.margin_impact_pct_points == null && strategy.offer.type !== "lead_magnet");

  return { errors, warnings };
}
