/**
 * The analyzer's landing-page read — which destinations to open, and getting each one read by the
 * SAME engine every other surface uses.
 *
 * ⚠️ THIS FILE IS THE WALK, NOT THE READ. Picking which pages a leaking campaign should open, in
 * what order, and how to stop paying twice for one URL is genuinely analyzer work: it needs the
 * funnel, the money lost per ad, and Meta's creative records. Judging the page is not, and used to
 * happen here anyway — a second scrape feeding screenshots straight into reason(). That read left
 * nothing behind, so the report, the panel and the campaign build could each describe the same page
 * differently, and the read the build paid for an hour earlier was paid for again.
 *
 * Now every destination goes through `resolvePageAudit`, which reuses a recent read, stores what it
 * does read, and hands back a row the owner can open. The analyzer's read is no longer special —
 * only its SITUATION is (`DIAGNOSING`: money is already spent and this page is where it is leaking).
 *
 * ⚠️ SEPARATE MODULE ON PURPOSE. `pageAuditStore` imports `destinationKey`/`normalizeWebUrl` from
 * landingPage.js, so putting this walk in landingPage.js would close an import cycle between the
 * two. ESM tolerates that until the day it does not.
 */

import { getCreative } from "@/services/meta/ads";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { isWebUrl, destinationKey, pickCandidates, proactiveCandidate } from "./landingPage";
import { resolvePageAudit, loadAuditBusiness, pageKey } from "./pageAuditStore";
import { loadPageFixTimes } from "./pageFixTimes";
import { PAGE_SITUATIONS } from "./pageAnalysisBrief";

/**
 * How many DISTINCT destinations one analysis reads, and how far down the ranked leakers we walk to
 * find them. Most campaigns run one or two pages, so the caps only bite on odd ones.
 */
const MAX_DESTINATIONS = 3;
const MAX_ADS_SCANNED = 8;

/**
 * The stage a PAGE can explain. Null on a proactive read: that ad's weakest step may well be
 * "clicks", which is an ad problem, not a page one, and passing it through would have the read
 * diagnose a leak on the wrong side of the click.
 */
const pageStage = (c) => (c.proactive ? null : c.funnel_graded?.weak_stage || null);

/** A destination that could not be opened. Kept so the analyzer can advise a manual check rather
 *  than silently dropping a leak it has no page for. */
function marker(candidate, url, extra) {
  return {
    readable: false,
    url: url || null,
    proactive: !!candidate.proactive,
    weak_stage: pageStage(candidate),
    ad_ref: candidate.ref || null,
    ad_name: candidate.name || null,
    audit: null,
    row: null,
    reused: false,
    ...extra,
  };
}

/**
 * What the visitor was PROMISED, in the ad's own words.
 *
 * ⚠️ THIS IS THE FIELD THAT MAKES THE MATCH CHECK ABOUT THE AD. Without it the read compares the
 * page against the product RECORD, which catches a price contradiction and misses the thing that
 * actually loses the click — the page not keeping the promise the visitor came for. The shared
 * brief gates on exactly this key (`hasAdCopy`), and the analyzer is the only surface that has a
 * live creative to fill it with.
 */
function adPromise(ad) {
  const parts = [ad?.headline, ad?.body || ad?.primary_text].filter(Boolean).map((s) => String(s).trim());
  return parts.length ? parts.join(" — ") : null;
}

/**
 * Read the landing pages this campaign is leaking money on.
 *
 * @param {string|null} accessToken   Meta token, for the getCreative fallback on an ad with no linkUrl
 * @param {Object} facts              gatherFacts output (needs `ads` with funnel grades + spend)
 * @param {Object} ctx
 * @param {Object} ctx.supabase       admin client — the analyzer runs server-side with no session
 * @param {string} ctx.userId
 * @param {Object} [ctx.product]      the product record, for the match check
 * @param {string} [ctx.productId]    the products row an audit is filed under
 * @param {Object} [ctx.business]     brand profile, so the read knows the business MODEL
 * @param {string} [ctx.objective]
 * @param {Array}  [ctx.creativeImages] attachCreativeContext output — the ad pictures, by ref
 * @param {Object} [ctx.meter]        billing meter for the vision call
 * @returns {Promise<Array>} [{ readable, url, ad_ref, ad_name, weak_stage, audit, row, reused }]
 */
export async function resolveLandingPageAudits(accessToken, facts, ctx = {}) {
  const leaking = pickCandidates(facts);
  // Nothing leaking is not a reason to skip the page — it is the cheapest moment to read it.
  // Falls back to the single highest-spend destination.
  const candidates = leaking.length ? leaking : proactiveCandidate(facts);
  if (!candidates.length) {
    dogfoodLog("[BLOT DOGFOOD] LP audit: no ads with a destination — nothing to read");
    return [];
  }
  if (!leaking.length) dogfoodLog("[BLOT DOGFOOD] LP audit: no leak — reading the top-spend destination as a routine check");

  const byRef = new Map((ctx.creativeImages || []).map((c) => [c.ref, c]));
  const seen = new Set();
  const picked = [];
  /**
   * Who the owner is, loaded through the store's own loader rather than translated from the
   * analyzer's business context.
   *
   * ⚠️ WITHOUT IT THE READ APPLIES ECOMMERCE HABITS TO EVERY BUSINESS — live on blot.dev it told a
   * SaaS free trial to put $59/month on the first screen. Loaded ONCE for the whole walk, not per
   * destination: three pages would otherwise be three identical queries.
   */
  const [business, fixTimes] = await Promise.all([
    ctx.business ?? loadAuditBusiness(ctx.supabase, ctx.userId),
    // A page the owner marked fixed is read again rather than reused. Once per walk, like business.
    loadPageFixTimes(ctx.supabase, ctx.userId),
  ]);

  // Bounded walk: without a cap, a campaign where every ad leaks and none carries a linkUrl would
  // fire one getCreative per ad just to find 3 distinct pages.
  for (const candidate of candidates.slice(0, MAX_ADS_SCANNED)) {
    if (picked.length >= MAX_DESTINATIONS) break;

    let url = candidate.linkUrl || null;
    if (!url && candidate.creativeId && accessToken) {
      const rich = await getCreative(accessToken, candidate.creativeId).catch(() => null);
      url = rich?.linkUrl || null;
    }
    if (!isWebUrl(url)) {
      // Only worth reporting for the worst bleeder — an unreadable destination on a minor leaker is
      // noise, and the marker costs prompt space.
      if (!picked.length) {
        picked.push(marker(candidate, url, { skipped_reason: url ? "not_a_web_page" : "no_destination_url" }));
      }
      continue;
    }

    const key = destinationKey(url);
    if (seen.has(key)) {
      dogfoodLog(`[BLOT DOGFOOD] LP audit: ${candidate.name || candidate.ref} shares an already-read page (${url}) — deduped`);
      continue;
    }
    seen.add(key);

    /**
     * ⚠️ THE AD'S COPY AND ITS PICTURE TRAVEL TOGETHER OR NOT AT ALL. Copy alone lets the read
     * claim it checked visual continuity it never saw; a picture with no copy gives it a promise it
     * cannot quote. `attachCreativeContext` only resolves images for the top-spend ads, so a minor
     * leaker legitimately has neither — and then the read falls back to the product record, which
     * is the honest degradation.
     */
    const shot = byRef.get(candidate.ref);
    const promise = adPromise(candidate);
    const adCreative = shot?.image && promise
      ? { image: shot.image, label: `THE AD whose clicks land on this page — "${candidate.name || candidate.ref}", which promises: ${promise}` }
      : null;

    const stage = pageStage(candidate);
    const fixedAt = fixTimes.get(pageKey(url)) || null;
    let result;
    try {
      result = await resolvePageAudit({
        supabase: ctx.supabase,
        userId: ctx.userId,
        url,
        // ad_promise rides on the campaign object; the brief gates the AD-match check on it.
        product: { ...(ctx.product || {}), ...(promise ? { ad_promise: promise } : {}) },
        productId: ctx.productId || null,
        business,
        objective: ctx.objective || null,
        meter: ctx.meter,
        // Money is already spent and this page is where it is leaking. That framing is the whole
        // difference between this read and the one the panel does.
        situation: PAGE_SITUATIONS.DIAGNOSING,
        leakNote: stage ? `${stage.replace(/_/g, " ")} is the step losing people` : null,
        adCreative,
        notBefore: fixedAt,
      });
    } catch (err) {
      // A page that could not be read must never cost the analysis. The marker tells the model to
      // advise a manual check instead of quietly dropping the leak.
      console.warn("[analyzer] landing-page read failed:", String(url).slice(0, 80), err.message);
      picked.push(marker(candidate, url, { skipped_reason: "read_error" }));
      continue;
    }

    if (!result?.audit || result.audit.status !== "ok") {
      picked.push(marker(candidate, url, {
        skipped_reason: result?.audit?.status === "dead" ? "dead_page" : "unreadable",
        // A dead page IS the finding, and it is stored — so the owner can still open it.
        row: result?.row || null,
        audit: result?.audit || null,
      }));
      continue;
    }

    picked.push({
      readable: true,
      url,
      proactive: !!candidate.proactive,
      weak_stage: stage,
      ad_ref: candidate.ref || null,
      ad_name: candidate.name || null,
      /**
       * ⚠️ ONLY A FRESH READ EVER SAW THE AD. Handing `adCreative` to resolvePageAudit does not mean
       * it was used: reuse short-circuits before auditLandingPage is called, so a read stored by the
       * campaign build an hour ago comes back having compared the page against the product RECORD
       * and nothing else. Reporting `matched_ad: true` there puts "checked against this ad's own
       * copy and picture" into the analysis prompt for a check that never happened — the precise
       * failure this whole consolidation exists to prevent.
       */
      matched_ad: !!adCreative && !result.reused,
      audit: result.audit,
      row: result.row,
      reused: result.reused,
      // When this read was made, so the analysis can say how old it is, and when the owner last
      // marked a fix to this page done (null when they have not this week).
      read_at: result.row?.created_at || result.audit?.created_at || null,
      fixed_at: fixedAt,
    });
    dogfoodLog(
      `[BLOT DOGFOOD] LP audit: ${result.reused ? "REUSED" : "FRESH"} read of ${url}`
        + ` — ${result.audit.verdict}, ${(result.audit.findings || []).length} finding(s)`
        + `${stage ? `, leaking at ${stage}` : " (routine, no leak)"}`
        + `${adCreative ? ", checked against the ad itself" : ", no ad creative to match against"}`
        + ` — row ${result.row?.id || "NOT STORED"}`,
    );
  }

  dogfoodLog(`[BLOT DOGFOOD] LP audit: fed ${picked.length} destination(s) to the analyzer`);
  return picked;
}
