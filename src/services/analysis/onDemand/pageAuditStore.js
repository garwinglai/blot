/**
 * pageAuditStore — the ONE place `landing_page_audits` is read from and written to.
 *
 * Three surfaces now produce a page analysis: the panel's Analyze button, the campaign build, and
 * the chat tool the owner reaches when they say "read it again, I changed it". All three want the
 * same four things — the product record, the brand profile, a stored row, and the answer to "have
 * we already read this page recently" — and the first of them grew all four inline in its route.
 * A second copy is how the panel and the build end up disagreeing about what "recent" means, or
 * about which price the match check compares against.
 *
 * ⚠️ THIS MODULE DOES NOT DECIDE WHAT A GOOD PAGE IS. auditLandingPage owns the read and
 * buildPageAnalysisBrief owns the standard. This is storage, reuse, and the two context loads.
 *
 * ⚠️ THE PRODUCT AND THE BUSINESS COME FROM THE RECORD, NEVER FROM A CALLER'S ARGUMENT. The whole
 * value of the match check is catching "your record says $34.95, the page says $37.00". A price
 * passed in by a browser could be anything, and one read off the page would simply agree with the
 * page.
 */

import { auditLandingPage } from "./auditLandingPage";
import { deletePageShots } from "./pageShots";
import { destinationKey, normalizeWebUrl } from "./landingPage";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * How long a stored read stands in for a fresh one.
 *
 * ⚠️ THIS IS A JUDGEMENT ABOUT PAGES, NOT A CACHE TTL, and the two would be set very differently.
 * A landing page is not edited daily; a week-old read of one is almost always still true, and
 * paying for two screenshot scrapes and a vision call to re-learn that is money the owner would
 * rather have in the auction. What makes the window safe is that reuse is never silent: the build
 * says which day it read the page and asks whether anything has changed since, so the owner — the
 * only one who knows whether they edited it — makes the call.
 */
export const AUDIT_REUSE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * "Is this the same page?" — looser than the analyzer's dedupe key on purpose.
 *
 * The build resolves its URL from plan_data, the panel takes whatever the owner typed, and Shopify
 * hands out both the bare and the www host for the same store. Compared strictly, those are three
 * different pages and the owner pays three times to read one. What stays significant is the rest
 * of the query string: ?variant= and ?color= genuinely change what a visitor lands on.
 *
 * The cost of being wrong is asymmetric, which is what sets the looseness. A false match reuses a
 * read of a near-identical URL; a miss charges for a scrape and a vision call that told us nothing
 * new. Neither is silent — the reuse is always named to the owner.
 */
export function pageKey(url) {
  const normalized = normalizeWebUrl(url) || String(url || "");
  return destinationKey(normalized)
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/**
 * The most recent usable read of this page, or null.
 *
 * ⚠️ ONLY status 'ok'. A row saying the page was dead or unreachable is a record of a MOMENT, not
 * of the page — reusing it would keep telling an owner their link is broken for a week after they
 * fixed it, which is the one failure that would make them stop believing the check.
 *
 * ⚠️ BOUNDED, AND MATCHED IN JS RATHER THAN IN THE QUERY. An unbounded `.select()` truncates at
 * 1000 rows with no error. The URL comparison has to be canonical (see pageKey), which SQL equality
 * cannot do, so this walks a short window of recent rows instead — served by the
 * (user_id, created_at DESC) index and capped well under anything that could truncate.
 *
 * ⚠️ SAME URL IS NOT THE SAME READ WHEN THE PRODUCT DIFFERS. Half the value of a page analysis is
 * the match check: the page's price against the RECORD's price, the page's offer against what the
 * ads promise. Two products can legitimately share a destination (a homepage, a collection), and
 * reusing product A's read for a campaign selling product B would hand the owner a price
 * contradiction about a product this campaign is not selling — stated with a build's authority.
 *
 * So a named product must match a named product. Either side being null stays permissive on
 * purpose: a read with no product simply never made the match check, which makes it thinner than
 * a fresh one, not wrong. Blocking those too would mean re-reading the same page for every
 * campaign, which is the cost this exists to avoid.
 *
 * @returns {Promise<Object|null>} the audit row, newest first, or null
 */
export async function findRecentAudit({ supabase, userId, url, productId = null, maxAgeMs = AUDIT_REUSE_WINDOW_MS, notBefore = null }) {
  if (!supabase || !userId || !url) return null;
  const key = pageKey(url);
  if (!key) return null;

  // `notBefore`: the owner changed the page then, so a read made before it describes a page that is gone.
  const windowStart = Date.now() - maxAgeMs;
  const cutoff = new Date(Math.max(windowStart, Date.parse(notBefore) || 0)).toISOString();
  const { data, error } = await supabase
    .from("landing_page_audits")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "ok")
    .gte("created_at", cutoff)
    .order("created_at", { ascending: false })
    .limit(40);

  if (error) {
    // A lookup that fails costs a re-read, never the build. Fall through to a fresh analysis.
    console.warn("[pageAuditStore] recent-audit lookup failed:", error.message);
    return null;
  }
  return (data || []).find(
    (row) => pageKey(row.url) === key
      && !(productId && row.product_id && row.product_id !== productId),
  ) || null;
}

/**
 * Write one completed read to the history.
 *
 * ⚠️ RETURNS NULL RATHER THAN THROWING WHEN THE INSERT FAILS, and sweeps the pictures on the way
 * out. The read is already paid for at this point, so losing the row must not lose the analysis:
 * every caller hands back what it read and simply has no id to open. The blobs, though, were
 * uploaded against a row that now does not exist, so nothing will ever reference them and the
 * 30-day prune (which walks ROWS) can never find them.
 */
export async function storeAudit({ supabase, userId, audit, productId = null, objective = null }) {
  if (!supabase || !userId || !audit) return null;

  const { data, error } = await supabase
    .from("landing_page_audits")
    .insert({
      user_id: userId,
      product_id: productId && UUID_RE.test(productId) ? productId : null,
      url: audit.url,
      objective: objective || null,
      status: audit.status,
      error: audit.error,
      verdict: audit.verdict,
      summary: audit.summary,
      findings: audit.findings,
      working: audit.working,
      speed: audit.speed,
      screenshot_url: audit.screenshot_url,
      platform: audit.platform,
      third_party: audit.third_party || [],
      page_type: audit.page_type,
      shot_paths: audit.shot_paths,
      content_hash: audit.content_hash,
    })
    .select()
    .single();

  if (error) {
    console.error("[pageAuditStore] insert failed:", error.message);
    if (audit.shot_paths) await deletePageShots([audit.shot_paths], { supabase });
    return null;
  }
  return data;
}

/**
 * Read a page and keep the result — or hand back the read we already have.
 *
 * This is the whole contract every surface wants: give me an analysis of this page, don't pay for
 * one I already own, and tell me which of those happened so I can say so out loud.
 *
 * ⚠️ `reused` IS PART OF THE ANSWER, NOT AN IMPLEMENTATION DETAIL. A reused read and a fresh one
 * look identical on screen, so every caller has to be able to say which it got — which is why this
 * is returned rather than logged.
 *
 * ⚠️ REUSE CANNOT BE VERIFIED BY A CONTENT HASH, AND IT WAS TRIED. A cheap text-only re-scrape
 * comparing `content_hash` against the stored row was built here to turn "has the page changed?"
 * from a question into a fact. MEASURED LIVE ON nomohaus.com 2026-08-29 AND REMOVED THE SAME HOUR:
 *   1. The text-only variant does not run DISMISS_ACTIONS, so its markdown still carries the cookie
 *      banner the stored read had dismissed. The two hashes could never match, by construction.
 *   2. Worse, and fatal on its own: TWO IDENTICAL FULL SCRAPES OF AN UNCHANGED PAGE HASH
 *      DIFFERENTLY. Run 1 and run 2 came back the same length and a different hash, because a
 *      third-party embed loaded in one and returned "ERR_BLOCKED_BY_CLIENT" in the other. A real
 *      store's page text is not deterministic between reads.
 * So the probe reported "changed" on every build, reuse never happened, and every build paid for a
 * full vision read. Anything built on `content_hash` as a change signal has the same flaw — see the
 * warning on it in landingPage.js.
 *
 * @returns {Promise<{audit, row, reused, unchanged, changedSince}>}
 *   `unchanged` / `changedSince` are always null / false today. They are kept in the shape because
 *   the callers already branch on them and would otherwise claim a freshness they never checked.
 *
 * @param {Object} params
 * @param {Object} params.supabase        the CALLER'S client — RLS on the page-shots bucket checks
 *   that every path starts with this user's id, which is what makes a wrong folder impossible
 * @param {string} params.userId
 * @param {string} params.url
 * @param {Object} [params.product]       match-check context ({selling, what_it_is, price, ...})
 * @param {string} [params.productId]     the products row this analysis is filed under
 * @param {Object} [params.business]      the brand profile, for the business-model read
 * @param {string} [params.objective]     campaign objective, when one is known
 * @param {Object} [params.meter]         billing meter for the vision call
 * @param {boolean} [params.reuse]        false forces a fresh read (the owner asked for one)
 * @param {number} [params.maxAgeMs]      how old a stored read may be and still stand in
 * @param {string} [params.notBefore]     ISO time the owner changed the page; older reads never stand in
 * @param {number} [params.speedWait]     how long to wait on a cold PageSpeed measurement
 * @param {AbortSignal} [params.abortSignal]
 * @param {string} [params.situation]     which of PAGE_SITUATIONS — the analyzer passes DIAGNOSING
 * @param {string} [params.leakNote]      the funnel stage losing people, for DIAGNOSING
 * @param {Object} [params.adCreative]    { image, label } — the ad whose clicks land here
 * @returns {Promise<{ audit: Object|null, row: Object|null, reused: boolean }>}
 */
export async function resolvePageAudit({
  supabase,
  userId,
  url,
  product = null,
  productId = null,
  business = null,
  objective = null,
  meter,
  reuse = true,
  maxAgeMs = AUDIT_REUSE_WINDOW_MS,
  notBefore = null,
  speedWait,
  abortSignal,
  situation,
  leakNote = null,
  adCreative = null,
}) {
  if (reuse) {
    const existing = await findRecentAudit({ supabase, userId, url, productId, maxAgeMs, notBefore });
    if (existing) return { audit: existing, row: existing, reused: true, unchanged: null, changedSince: false };
  }

  const audit = await auditLandingPage({
    url,
    product,
    business,
    objective,
    meter,
    /**
     * ⚠️ A DELIBERATE RE-READ HAS TO RE-MEASURE. The speed cache holds a reading for 24 hours, so
     * a re-analysis of a page the owner just fixed would hand back the number from BEFORE the fix
     * — telling them their work did nothing, which is worse than showing no number at all.
     */
    forceFresh: !reuse,
    speedWait,
    abortSignal,
    // ⚠️ THE PICTURES ARE WHAT MAKE THE REPORT OPENABLE LATER. Without a storage target the read
    // still runs and still answers, it just leaves nothing behind to look at.
    //
    // ⚠️ AND null, NOT AN OBJECT OF NULLS. auditLandingPage tests the target for truthiness, so
    // `{ supabase: null }` reads as "yes, store them" and sends the upload at a client that isn't
    // there — a thrown error swallowed by a catch, on every read a caller without a session makes.
    storage: supabase && userId ? { supabase, userId } : null,
    // Passed straight through. `situation` is undefined for the panel and the build, which lets
    // auditLandingPage keep its own default rather than this file restating it.
    situation,
    leakNote,
    adCreative,
  });

  const row = await storeAudit({ supabase, userId, audit, productId, objective });
  return { audit, row, reused: false, unchanged: null, changedSince: false };
}

/**
 * Who the owner is, from their own brand profile.
 *
 * ⚠️ ONLY THE FIELDS THAT CHANGE A PAGE JUDGMENT. The brand kit also carries colours, fonts and
 * assets, none of which say anything about whether a page converts — and every field shipped is
 * tokens spent on the one call that already sends fourteen screenshots.
 *
 * ⚠️ AND IT IS NOT OPTIONAL CONTEXT. Live on blot.dev — a SaaS free trial — the read recommended
 * putting $59/month on the first screen: right for a checkout, wrong for a trial funnel, and
 * unknowable from a price and an objective alone. A business MODEL cannot be inferred from a number.
 *
 * Null rather than an empty object when the profile is blank, so the brief omits the block entirely
 * instead of asking the model to reason from an empty JSON object.
 */
export async function loadAuditBusiness(supabase, userId) {
  if (!supabase || !userId) return null;
  const { data } = await supabase
    .from("business_profiles")
    .select("business_name, business_description, industry, target_audience")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  const business = {
    name: data.business_name || null,
    what_they_do: data.business_description || null,
    industry: data.industry || null,
    who_they_sell_to: data.target_audience || null,
  };
  return Object.values(business).some(Boolean) ? business : null;
}

/** The product record, or null. Scoped to the caller, so an id belonging to someone else is a miss. */
export async function loadAuditProduct(supabase, userId, productId) {
  if (!supabase || !userId || !productId || !UUID_RE.test(productId)) return null;
  const { data } = await supabase
    .from("products")
    .select("id, title, price_cents, product_type, aov_cents, aov_source")
    .eq("id", productId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!data) return null;
  /**
   * ⚠️ SENDING THE ENTRY PRICE WITHOUT THE TYPICAL ORDER MADE THE CHEAPEST OPTION LOOK LIKE THE
   * ANSWER. nomohaus.com's record holds $37 as the single-unit price and $99 as the typical order.
   * Handed only the $37, Blot decided the buy box should lead with it and recommended changing the
   * default away from the three-pack: a change that would drag the typical order back toward $37.
   */
  return {
    id: data.id,
    selling: data.title || null,
    what_it_is: data.product_type || null,
    price: data.price_cents != null ? `$${(data.price_cents / 100).toFixed(2)}` : null,
    typical_order: typicalOrder(data.aov_cents, data.aov_source),
  };
}

/**
 * What a customer actually spends, AND WHERE THAT NUMBER CAME FROM.
 *
 * ⚠️ A BARE NUMBER IN A JSON BLOB HAS NO STANDING, AND THAT IS WHY IT KEPT LOSING. Seven runs on
 * nomohaus.com opened with "default the buy box to Buy 1 at $37" — the last one arguing from
 * general sticker-shock reasoning, against a $99 typical order sitting right there in the context.
 * A model weighing a well-known conversion principle against an unlabelled field will take the
 * principle every time, and it is not wrong to: nothing said the field was anything more than a
 * preference.
 *
 * This is the same fix the speed section already uses. A Lighthouse simulation and 28 days of real
 * Chrome visitors are both "a number of seconds" until you say which is which, so `source` travels
 * with every reading and the read never presents a prediction as a measurement. Money deserves the
 * same care.
 *
 * ⚠️ AND THE TWO SOURCES ARE NOT EQUALLY STRONG, SO THEY DO NOT GET THE SAME SENTENCE.
 * `shopify_basket` is computed from real paid orders containing this product. `user_manual` is the
 * owner typing it in — not a measurement, but the highest-authority source this system has by
 * design: syncProductBasketAovs refuses to overwrite it, because they may know about bundles and
 * pricing we cannot see. Either way it beats a guess about what a stranger's visitors do. Anything
 * else gets the bare figure and no claim at all.
 */
export function typicalOrder(aovCents, source) {
  if (aovCents == null) return null;
  const amount = `$${(aovCents / 100).toFixed(2)}`;
  if (source === "shopify_basket") {
    return `${amount}, the average order total across their real paid orders containing this product`;
  }
  if (source === "user_manual") return `${amount}, the figure the owner entered themselves`;
  return amount;
}
