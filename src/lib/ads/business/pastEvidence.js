/**
 * WHICH of the owner's past campaigns this plan learns from — and what it says out
 * loud about the ones it does not.
 *
 * ## ⚠️ Selection needs a relevance test and a reliability floor, or it picks by cost
 *
 * `loadPastMetaAdSets` sorts by lifetime spend and returns the top 100. Sorting those
 * by `cost_per_result_cents` descending and speaking the top three plans from whatever
 * is, by construction, the most expensive failure on the account — with no relevance
 * test, no event-type test, and no reliability floor. A campaign with one conversion
 * has no cost per result. It has one conversion.
 *
 * `relevanceMatcher` weighs past ad sets for relevance, tags each with what is portable
 * (auction price, creative response, or the whole funnel), and tiers the result on
 * event volume × freshness — wired into `computeBudgetRecommendation`. This module is
 * the other half: the deterministic reliability floor, and the accounting of what was
 * set aside.
 *
 * ## ⚠️ And it always says when it used nothing
 *
 * Silently discarding an owner's own campaigns is the worst available outcome. They
 * know that history exists; if Blot never mentions it, the only two readings are that
 * Blot could not see it or did not bother. Both are worse than the truth, which is
 * usually "it ran for five days on $24 and cannot tell us anything". Saying that is
 * the whole trust win — it is a judgment the owner can check, and it is the thing an
 * agency charging $3k a month would never volunteer.
 *
 * Pure. No I/O, no clock — the caller supplies everything.
 */

import { formatMoney } from "@/lib/utils/money";
import { defaultOptimizationEvent } from "@/lib/ads/plan/resolveOptimization";

/** Below this, Meta's own numbers are noise. Same floor `preFilterAdSets` uses. */
export const SPEND_FLOOR_CENTS = 5000;
/** Fewer results than this and there is no average, there is an anecdote. */
export const THIN_CONVERSIONS = 10;
/** Meta's documented learning-phase exit. Above this the numbers are readable. */
export const READABLE_CONVERSIONS = 50;
/** One learning week. Shorter than this and the ad set never left exploration. */
export const SHORT_RUN_DAYS = 7;
/** How many past campaigns get spoken about. Three makes the point. */
export const MAX_SPOKEN = 3;

/**
 * What a past ad set must have MEASURED for its cost to be this campaign's cost.
 *
 * ⚠️ Derived from the objective's own optimization event, never a private map. The
 * optimization events live once, in resolveOptimization.js; a private copy here would
 * drift from it the way the budget path's hardcoded "PURCHASE" once did. This
 * translates that single source into the insight action slug Meta reports conversions
 * under, which is the only extra step.
 *
 * ⚠️ A cost-per-lead is not a cost-per-purchase. The whole reason `event_type` exists
 * on past performance is that treating them as one number is how lead-gen costs leak
 * into sales projections.
 */
const EVENT_SLUG = {
  PURCHASE: "purchase",
  LEAD: "lead",
  COMPLETE_REGISTRATION: "complete_registration",
  SUBSCRIBE: "subscribe",
};

/**
 * The event this campaign's cost is denominated in, or null when the objective buys
 * attention rather than a conversion.
 */
export function intendedEventType(objective) {
  if (!objective) return null;
  return EVENT_SLUG[defaultOptimizationEvent(objective)] || null;
}

/**
 * The new campaign's intent, in the shape `relevanceMatcher` consumes.
 *
 * ⚠️ The landing URL is set three ways on purpose. `preFilterAdSets` reads
 * `landing_page_url || product_url`; `detectCleanSegmentRollup` reads
 * `landing_url || landing_page_url`. One value, three keys, so neither reader
 * silently sees nothing and waves every ad set through.
 *
 * ⚠️ And the optimization event comes off the objective, not a constant — a hardcoded
 * PURCHASE here would match a leads campaign against purchase history.
 */
export function buildDiagnosisIntent({ product, objective, industry = null, nowIso = null }) {
  const url = product?.product_url || product?.landing_page_url || null;
  return {
    product: {
      id: product?.id || null,
      name: product?.title || product?.name || null,
      type: product?.product_type || null,
      price_cents: product?.price_cents ?? null,
      aov_cents: product?.aov_cents ?? product?.price_cents ?? null,
      margin_pct: product?.margin_percent ?? null,
      landing_url: url,
      landing_page_url: url,
      product_url: url,
      industry,
    },
    // Every campaign the chat plans is cold prospecting. Retention is a later,
    // explicit choice, and claiming it here would match the wrong history.
    planned_audience_role: "cold",
    planned_optimization_event: objective ? defaultOptimizationEvent(objective) : null,
    current_iso_date: (nowIso || new Date().toISOString()).slice(0, 10),
  };
}

/**
 * What the owner's own tag says about whether this campaign sold the thing we are
 * about to sell.
 *
 * ## ⚠️ The tag is asymmetric, and reading it symmetrically would delete the feature
 *
 * `campaigns.product_id` is set by the "Link a product" modal and by Blot's own build
 * path. The Meta import never sets it, so on most accounts almost every imported
 * campaign carries no tag while most Blot-built ones do. The two directions carry
 * completely different weight:
 *
 *   - tagged to THIS product   → a human said so. Strongest product signal available,
 *                                and it beats a landing-URL guess.
 *   - tagged to ANOTHER product → also a human. Hard exclude, and we can name the
 *                                reason in a way the owner recognises.
 *   - no tag at all            → says nothing. Most imported campaigns are here.
 *                                Treating it as "not this product" would throw away
 *                                essentially all history on every account.
 *
 * Untagged therefore falls through to the landing-URL inference, and everything built
 * on it is labelled inferred rather than confirmed — because that is what it is.
 */
export function productVerdict(row, productId) {
  if (!productId || !row?.tagged_product_id) return "inferred";
  return row.tagged_product_id === productId ? "confirmed" : "different_product";
}

/** The fields a diagnosis can actually speak, off the loader's nested shape. */
function normalizeRow(r) {
  const p = r?.performance || {};
  const spend = Number(p.spend_cents);
  // No spend means it never delivered, so it says nothing at all about anything.
  if (!Number.isFinite(spend) || spend <= 0) return null;
  const conversions = Number(p.conversions);
  const costPer = Number(p.cost_per_event_cents);
  const days = Number(r?.dates_active?.days_active);
  return {
    ad_set_id: r?.ad_set_id || null,
    campaign_id: r?.campaign_id || null,
    campaign: typeof r?.campaign_name === "string" ? r.campaign_name : null,
    ad_set_name: typeof r?.ad_set_name === "string" ? r.ad_set_name : null,
    // The product the owner tagged, and what the campaign asked Meta for. Both are
    // null on older cached rows, which reads as "we do not know" — never as a no.
    tagged_product_id: r?.tagged_product_id || null,
    campaign_objective: typeof r?.campaign_objective === "string" ? r.campaign_objective : null,
    spend_cents: spend,
    conversions: Number.isFinite(conversions) ? conversions : 0,
    event_type: typeof p.event_type === "string" && p.event_type !== "none" ? p.event_type : null,
    cost_per_result_cents: Number.isFinite(costPer) && costPer > 0 ? costPer : null,
    killed_in_learning: p.killed_in_learning === true,
    learning_exited: p.learning_phase_exited === true,
    days_active: Number.isFinite(days) && days > 0 ? days : null,
  };
}

/**
 * Why this ad set's numbers cannot steer a plan. Empty means they can.
 *
 * ⚠️ Each entry is a sentence the owner can check, not a label. "low spend" tells
 * them nothing; "$24 spent, under the $50 where Meta's numbers start to mean
 * anything" tells them exactly what bar was applied and lets them argue with it.
 */
export function blockingReasons(row, { currency = "USD", productId = null, productNames = null } = {}) {
  const out = [];
  /**
   * ⚠️ Checked first, and it is the only blocker that comes from a human rather than a
   * threshold. Every other reason here is Blot's arithmetic about whether numbers can
   * be read. This one is the owner telling us, through the Link a product modal, that
   * the campaign sold something else — so it outranks anything we could infer, and it
   * is worth naming the product back to them because that is a fact they can check.
   */
  if (productVerdict(row, productId) === "different_product") {
    const other = productNames?.get?.(row.tagged_product_id);
    out.push(other
      ? `you linked that campaign to ${other}, not this product`
      : "you linked that campaign to a different product");
    return out;
  }
  if (row.spend_cents < SPEND_FLOOR_CENTS) {
    out.push(
      `${formatMoney(row.spend_cents, currency)} spent, under the ${formatMoney(SPEND_FLOOR_CENTS, currency)}`
      + " where Meta's numbers start to mean anything",
    );
  }
  if (row.conversions <= 0) {
    out.push("no results at all, so there is no cost per result to read");
  } else if (row.conversions < THIN_CONVERSIONS) {
    out.push(`${row.conversions} result${row.conversions === 1 ? "" : "s"}, too few to average`);
  }
  if (row.days_active != null && row.days_active < SHORT_RUN_DAYS) {
    out.push(`ran ${row.days_active} day${row.days_active === 1 ? "" : "s"}, less than one learning week`);
  }
  return out;
}

/** True but survivable. These get spoken alongside the number, not instead of it. */
function caveats(row, { intendedEvent, objective, productId }) {
  const out = [];
  if (row.killed_in_learning) {
    out.push("stopped before it left the learning phase, so that cost is exploration cost, not what it would have settled at");
  } else if (row.conversions < READABLE_CONVERSIONS) {
    out.push(`${row.conversions} results is under Meta's 50, so read it as a direction, not a number`);
  }
  /**
   * ⚠️ The declared objective outranks what happened to convert, and it is a different
   * question. `event_type` is whatever Meta counted — a leads campaign that caught one
   * stray purchase reads as event_type "purchase" and is still not a sales campaign.
   * The objective is what the owner asked Meta to go and find, which is what decides
   * whose auction it competed in and which people it was shown to.
   */
  const pastObjective = (row.campaign_objective || "").toUpperCase();
  const planObjective = String(objective || "").toUpperCase();
  if (pastObjective && planObjective && pastObjective !== planObjective) {
    out.push(
      `it ran as a ${row.campaign_objective.toLowerCase()} campaign and this one is ${planObjective.toLowerCase()},`
      + " so Meta was buying a different person — what it cost to reach people carries over, what it cost to get a result does not",
    );
  } else if (intendedEvent && row.event_type && row.event_type !== intendedEvent) {
    // Falls back to the measurement when the objective is unknown (an older cached row).
    out.push(`it measured ${row.event_type}s, not ${intendedEvent}s, so its cost is not this campaign's cost`);
  }
  /**
   * ⚠️ Said out loud because it is a guess. Most imported campaigns carry no product
   * tag, so almost every match on a real account is inferred from where the ads
   * pointed. That is usually right and it is not the owner's word, so it gets stated
   * as an inference they can correct rather than presented as a fact about their
   * account.
   */
  if (productId && productVerdict(row, productId) === "inferred") {
    out.push("nobody linked that campaign to a product, so this is read off where its ads pointed — say so, and let them correct it");
  }
  return out;
}

/** What the relevance matcher said about each ad set, keyed for lookup. */
function verdicts(relevance) {
  const map = new Map();
  for (const m of relevance?.matched_ad_sets || []) {
    if (m?.ad_set_id) map.set(m.ad_set_id, { matched: m.role !== "exclude_for_projection", role: m.role, why: m.reason || null, weight: Number(m.weight) || 0 });
  }
  for (const e of relevance?.excluded_ad_sets || []) {
    if (e?.ad_set_id && !map.has(e.ad_set_id)) map.set(e.ad_set_id, { matched: false, role: null, why: e.reason || null, weight: 0 });
  }
  return map;
}

/** What a non-full role actually leaves portable, in the owner's terms. */
const ROLE_LIMIT = {
  cpm_ctr_only: "what it cost to reach people and how many clicked carries over; its conversion rate does not",
  cpm_only: "it was a different audience, so only what it cost to reach people carries over",
};

function speakable(row, currency) {
  return {
    ad_set_id: row.ad_set_id,
    campaign_id: row.campaign_id,
    campaign: row.campaign,
    ad_set_name: row.ad_set_name,
    spend_display: formatMoney(row.spend_cents, currency),
    spend_cents: row.spend_cents,
    conversions: row.conversions,
    event_type: row.event_type,
    campaign_objective: row.campaign_objective,
    tagged_product_id: row.tagged_product_id,
    cost_per_result_cents: row.cost_per_result_cents || null,
    cost_per_result_display: row.cost_per_result_cents ? formatMoney(row.cost_per_result_cents, currency) : null,
    days_active: row.days_active,
    killed_in_learning: row.killed_in_learning,
  };
}

/**
 * Decide what this plan learns from, and account for everything it does not.
 *
 * @param {Object} p
 * @param {Array|null} p.pastAdSets  loadPastMetaAdSets output
 * @param {Object|null} p.relevance  relevanceMatcher output; null when it did not run
 * @param {string|null} p.objective  SALES / LEADS / …, for the event-type test
 * @param {string|null} p.pinnedCampaignId  the campaign the OWNER picked, if they did
 * @param {string|null} p.productId  the product being planned, for the owner's own tag
 * @param {Map|null} p.productNames  product id → title, so an exclusion names the product
 * @param {string} p.currency
 */
/**
 * A campaign that was SET ASIDE, as it is allowed to travel: its name, and why, in words.
 *
 * ⚠️ NO FIGURES. NONE. A set-aside campaign's numbers are the numbers we just decided
 * cannot be read, and handing them over with the reason attached hands over the
 * ingredients of the very average the reason forbids. Live 2026-09-21, campaign
 * `deb4c21d`: two campaigns were correctly set aside — one lead at $345.47, five leads on
 * $24.71 — the record priced the plan on the $94.12 category benchmark exactly as it
 * should, and Blot then told the owner the goal was **$61.70, "what your own recent ads
 * actually paid across 6 results"**. That is ($345.47 + $24.71) / 6. It blended a campaign
 * that got one lead with one that spent twenty-four dollars, and presented the result as
 * measured fact.
 *
 * ⚠️ EACH CAMPAIGN IS INDEPENDENT AND AVERAGING THEM IS A LIE (owner call 2026-09-21). The
 * blend describes neither campaign and no campaign that could be run. Two thin readings
 * do not add up to one good one.
 *
 * The rule this follows is the one the ads step already proved: a figure a model cannot
 * see is a figure it cannot quote. Telling it not to average, while giving it the
 * numerator and the denominator, is an instruction competing with its own context.
 *
 * The owner loses nothing real: "too few results to average" is the whole reason, and the
 * precise count was never what made it true. A campaign they PICK stops being set aside,
 * and its numbers come back with it.
 */
function setAsideEntry(row, why) {
  return {
    campaign: row.campaign,
    ad_set_name: row.ad_set_name,
    campaign_id: row.campaign_id,
    ad_set_id: row.ad_set_id,
    campaign_objective: row.campaign_objective,
    event_type: row.event_type,
    killed_in_learning: row.killed_in_learning,
    why,
  };
}

/**
 * Why it was set aside, said without a number in it. `blockingReasons` keeps its figures
 * for the CAVEATS on a campaign that is being used, where the numbers are already in play.
 */
const MONEYLESS = [
  [/^\$[\d,.]+ spent, under the \$[\d,.]+/, "barely any spend behind it, under the point"],
  [/^\d+ results?, too few to average$/, "too few results to average"],
  [/^ran \d+ days?, less than one learning week$/, "it ran less than one learning week"],
];

export function wordedReason(reason) {
  const text = String(reason || "");
  for (const [pattern, replacement] of MONEYLESS) {
    if (pattern.test(text)) return text.replace(pattern, replacement);
  }
  return text;
}

export function selectPastEvidence({
  pastAdSets, relevance = null, objective = null, pinnedCampaignId = null,
  productId = null, productNames = null, currency = "USD",
}) {
  const rows = (Array.isArray(pastAdSets) ? pastAdSets : []).map(normalizeRow).filter(Boolean);
  const intendedEvent = intendedEventType(objective);
  const verdictById = relevance ? verdicts(relevance) : null;
  const pinned = pinnedCampaignId
    ? rows.some((r) => r.campaign_id === pinnedCampaignId || r.ad_set_id === pinnedCampaignId)
    : false;

  const used = [];
  const setAside = [];

  for (const row of rows) {
    const blockers = blockingReasons(row, { currency, productId, productNames });
    // The matcher only gets a say once the row clears the reliability floor —
    // an ad set with one conversion is not evidence however well it matches.
    const verdict = verdictById && row.ad_set_id ? verdictById.get(row.ad_set_id) : null;
    const unmatched = verdictById && (!verdict || !verdict.matched);
    /**
     * ⚠️ The owner's pick overrides every test here, and keeps its warnings.
     *
     * They know their account. If they say a campaign is the fair comparison, it is —
     * the same override `forceUsePastData` already gives the budget path. What must
     * not happen is the warnings disappearing with the block: a thin campaign the
     * owner insisted on is still thin, and the reasons move into the caveats so they
     * are still spoken beside the number.
     */
    const isPick = pinned && (row.campaign_id === pinnedCampaignId || row.ad_set_id === pinnedCampaignId);
    if (!isPick && (blockers.length || unmatched || pinned)) {
      setAside.push(setAsideEntry(row, pinned && !blockers.length && !unmatched
        ? "they picked a different campaign as the comparison"
        : blockers.length
          ? blockers.map(wordedReason).join("; ")
          : verdict?.why || "it is not the same kind of campaign as the one being planned"));
      continue;
    }
    used.push({
      ...speakable(row, currency),
      weight: isPick ? 1 : verdict?.weight ?? null,
      role: verdict?.role ?? null,
      match_reason: isPick ? "the owner picked this one as the comparison" : verdict?.why ?? null,
      role_limit: verdict?.role ? ROLE_LIMIT[verdict.role] || null : null,
      owner_picked: isPick,
      product_match: productVerdict(row, productId),
      caveats: [...blockers, ...caveats(row, { intendedEvent, objective, productId })],
    });
  }

  /**
   * A campaign the owner LINKED to this product leads, ahead of anything we matched
   * ourselves — their word about their own account beats our inference from a landing
   * URL. After that: the matcher's weight, then the one with the most results behind it.
   */
  const confirmed = (u) => (u.product_match === "confirmed" ? 1 : 0);
  used.sort((a, b) => confirmed(b) - confirmed(a)
    || (b.weight ?? 0) - (a.weight ?? 0)
    || b.conversions - a.conversions
    || b.spend_cents - a.spend_cents);
  // Nothing to sort on any more: a set-aside campaign carries no figures. Insertion
  // order is the account's own, which is as good an order as any for a list of names.

  /**
   * ⚠️ Readable is about statistical power, not provenance, and the two must not be
   * collapsed. An untagged campaign with 400 purchases is a number you can read; the
   * fact that we inferred its product from a landing URL is a caveat to speak, not a
   * reason to call 400 conversions thin. Tested on the facts rather than on whether
   * the caveat list is empty, so adding a caveat can never silently downgrade a tier.
   */
  const objectiveMatches = (u) => !u.campaign_objective
    || !objective
    || u.campaign_objective.toUpperCase() === String(objective).toUpperCase();
  const readable = used.filter((u) => u.conversions >= READABLE_CONVERSIONS
    && (!intendedEvent || u.event_type === intendedEvent)
    && !u.killed_in_learning
    && objectiveMatches(u)
    && u.product_match !== "different_product");

  /**
   * ⚠️ The question is only worth asking when the owner knows something we do not.
   * Two usable campaigns measuring the same event are not a question — average them.
   * Two measuring different events, or selling different things, genuinely are: only
   * the owner can say which one this campaign is the sequel to.
   *
   * A confirmed tag answers the question before it is asked. If the owner has already
   * linked a campaign to this product, that IS the answer — asking again would be
   * asking them to repeat themselves.
   */
  const spans = new Set(used.map((u) => `${u.campaign_objective || u.event_type || "none"}`));
  const ambiguous = !pinned
    && !used.some((u) => u.product_match === "confirmed")
    && used.length >= 2
    && spans.size > 1;
  const foundButUnused = !pinned && rows.length > 0 && used.length === 0;

  return {
    // Everything that ever delivered. `first_campaign` keys off this, so a thin
    // campaign still means they are not a first-timer.
    count: rows.length,
    /**
     * ⚠️ NO ACCOUNT-WIDE SPEND TOTAL. It was the surviving half of the division. Live
     * 2026-09-22, after the per-campaign figures had already been stripped: "they spent
     * $370 total and were both killed in learning with 6 results between them" — $370.18
     * from here, 6 from delivery.ad_attributed_results, one sentence apart and $61.70
     * between them. It refused to divide that time. The point is that it could.
     *
     * Nothing read it (`count` is what `first_campaign` keys off), and "you have spent
     * money on Meta before" is already carried by `count` and `reliability`.
     */
    used: used.slice(0, MAX_SPOKEN),
    used_count: used.length,
    set_aside: setAside.slice(0, MAX_SPOKEN),
    set_aside_count: setAside.length,
    reliability: rows.length === 0 ? "none"
      : used.length === 0 ? "thin"
        : readable.length ? "strong" : "moderate",
    /**
     * ⚠️ History exists and none of it is being used: that has to be said out loud,
     * every time, or the only readings left are that Blot could not see it or did not
     * bother.
     */
    found_but_unused: foundButUnused,
    ask_which: ambiguous,
    owner_picked: pinned,
    matcher_ran: Boolean(relevance),
    match_quality: relevance?.match_quality || null,
    any_killed_in_learning: rows.some((r) => r.killed_in_learning),
    /**
     * ⚠️ ONLY WHEN THE PICKER IS ACTUALLY GOING UP. Every candidate row carries a detail
     * line with its own spend and cost per result ("1 lead · 33 days · $345.47 each"),
     * which is exactly right on a card the owner is choosing from and is loose cost data
     * sitting in the prompt on every turn that is not asking. Same leak as set_aside.
     */
    candidates: ambiguous ? pickerCandidates(rows, currency) : [],
  };
}

/** How many campaigns the picker offers before it is a list, not a choice. */
const MAX_CANDIDATES = 8;

/**
 * The owner's campaigns as a choosable list — one row per CAMPAIGN, not per ad set.
 *
 * ⚠️ Rolled up, because the owner named campaigns and we store ad sets. A campaign
 * running four ad sets would otherwise appear four times under one name, which is a
 * picker that cannot be answered. Spend and results sum; the detail line carries what
 * they need to choose with, in their own numbers.
 */
export function pickerCandidates(rows, currency = "USD") {
  const byCampaign = new Map();
  for (const row of rows) {
    const id = row.campaign_id || row.ad_set_id;
    if (!id) continue;
    const at = byCampaign.get(id) || {
      id,
      name: row.campaign || row.ad_set_name || "Unnamed campaign",
      spend_cents: 0,
      conversions: 0,
      event_type: row.event_type,
      days_active: row.days_active,
    };
    at.spend_cents += row.spend_cents;
    at.conversions += row.conversions;
    at.event_type = at.event_type || row.event_type;
    at.days_active = Math.max(at.days_active || 0, row.days_active || 0) || null;
    byCampaign.set(id, at);
  }
  return [...byCampaign.values()]
    .sort((a, b) => b.spend_cents - a.spend_cents)
    .slice(0, MAX_CANDIDATES)
    .map((c) => ({
      id: c.id,
      name: c.name,
      // The picker parses `spend` as cents, matching what the analyst path sends.
      spend: c.spend_cents,
      detail: [
        `${c.conversions} ${c.event_type || "result"}${c.conversions === 1 ? "" : "s"}`,
        c.days_active ? `${c.days_active} days` : null,
        `${formatMoney(Math.round(c.spend_cents / Math.max(c.conversions, 1)), currency)} each`,
      ].filter(Boolean).join(" · "),
    }));
}
