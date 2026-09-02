/**
 * Rows, put back together into the payload every research surface already reads.
 *
 * ⚠️ THE SHAPE IS UNCHANGED ON PURPOSE. CompetitorReport, LeadCompetitors and
 * the angle matrix all read `brands[].ads[]`, `market`, `read` and `winners`,
 * and none of them should care that the storage underneath moved. Recomposing
 * here keeps the storage switch to one layer instead of spreading a schema
 * change through the component tree.
 *
 * ⚠️ THE STATS ARE COMPUTED, NEVER READ BACK. `market` and each brand's `stats`
 * used to be frozen at write time, which meant a 90-day bar could never be
 * retuned and an ad that crossed it after the run kept reporting as unproven.
 * They are derived from the ad rows on every read now, which is the whole reason
 * the columns were dropped from the payload.
 *
 * ⚠️ AND THEY ARE COMPUTED OVER EVERY AD, NOT THE FIVE ON SCREEN. That is the
 * point of storing the library: a brand running eleven ads of which six are
 * proven reported "5 of 5" when only the display slice survived.
 */

import { adStats, marketStats } from "@/lib/ads/research/competitorStats";

/**
 * One stored row, back in the shape the cards read.
 *
 * ⚠️ `ad_delivery_start_time` IS REBUILT AS A BARE DATE. The column is a date,
 * and the original string was midnight Pacific wearing a UTC suffix. Emitting
 * the day alone parses as UTC midnight everywhere, which is the same answer on
 * every machine — the old value was not.
 */
export function adFromRow(row, pageName) {
  return {
    id: row.meta_ad_id,
    page_name: pageName,
    ad_delivery_start_time: row.started_on,
    is_active: row.is_active,
    media_type: row.media_type,
    variations: row.variations,
    ad_creative_bodies: row.body ? [row.body] : [],
    ad_creative_link_titles: row.headline ? [row.headline] : [],
    cta_text: row.cta_text,
    link_domain: row.link_domain,
    link_url: row.link_url,
    ad_snapshot_url: row.snapshot_url,
    creative_thumb_url: row.thumb_url,
    creative_thumb_path: row.thumb_path,
    creative_image_url: row.thumb_url,
    creative_video_url: row.video_url,
    publisher_platforms: row.platforms || [],
    angle: row.angle,
    hook: row.hook,
    offer: row.offer,
  };
}

/**
 * Longest-running first.
 *
 * ⚠️ THIS IS A DELIBERATE CHANGE FROM relevantFirst's ORDER, AND IT MATCHES WHAT
 * THE PANEL ALREADY CLAIMS. RunMeta prints "Longest-running ads first, because
 * Meta publishes no spend or click-through" under every report, while the stored
 * order was relevance-gated and only then longevity-sorted. Rows carry no
 * position, so an order has to be chosen, and the one the copy promises is the
 * honest choice. meta_ad_id breaks ties so two runs of the same data agree.
 */
/**
 * One rival's numbers, with the same split the SQL view draws.
 *
 * ⚠️ `live` IS THE LIBRARY, `ads_read` IS WHAT WE STORED, AND CONFLATING THEM
 * SILENTLY SHRANK EVERY OLD REPORT. adStats counts the rows it is given, and for
 * the eighteen runs written before the library was stored that is the displayed
 * five — so a rival whose slate was eleven ads reported five, and the market
 * total fell from 21 to 12 the moment reads moved to rows. `live_ad_count` is
 * the count the run actually measured and it is on the row, so it stays the
 * answer to "how many ads do they run".
 *
 * Durability and format stay over the ads we hold, because those are the only
 * ones whose dates and types we can check. On a run written from now on the two
 * are the same number and this reduces to what it always was.
 */
function statsFor(brand, ads) {
  const stats = adStats(ads);
  const live = Number.isInteger(brand?.live_ad_count) ? brand.live_ad_count : stats.live;
  return { ...stats, live, ads_read: stats.live };
}

const byRunLength = (a, b) =>
  String(a.started_on).localeCompare(String(b.started_on))
  || String(a.meta_ad_id).localeCompare(String(b.meta_ad_id));

/**
 * @param {Object} args
 * @param {Object} args.run — the competitor_research_runs row
 * @param {Array} [args.terms]
 * @param {Array} [args.brands]
 * @param {Array} [args.ads]
 * @param {Array} [args.findings]
 * @returns {Object} the payload shape researchCompetitors produces
 */
export function researchFromRows({ run, terms = [], brands = [], ads = [], findings = [] }) {
  const byBrand = new Map();
  for (const ad of ads) {
    if (!byBrand.has(ad.brand_id)) byBrand.set(ad.brand_id, []);
    byBrand.get(ad.brand_id).push(ad);
  }

  const kept = brands
    .filter((b) => b.status !== "discarded")
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  const composed = kept.map((b) => {
    const rows = (byBrand.get(b.id) || []).slice().sort(byRunLength);
    const all = rows.map((r) => adFromRow(r, b.page_name));
    return {
      page_id: b.page_id,
      page_name: b.page_name,
      link_domain: b.link_domain,
      page_url: b.page_url,
      // The whole library, which is what the count always meant.
      ad_count: b.live_ad_count ?? all.length,
      found_by_term: b.found_by_term || null,
      peer_class: b.peer_class || null,
      ads: rows.filter((r) => r.displayed).map((r) => adFromRow(r, b.page_name)),
      /**
       * ⚠️ EVERY AD'S DATE, DISPLAYED OR NOT, AND NOTHING ELSE. The timeline is
       * the only thing that needs the stored library, and it needs four fields
       * per ad rather than a whole card. Handing it `all` would ship twenty-five
       * ad bodies per rival to a browser that renders five.
       */
      timeline: rows.map((r) => ({
        started_on: r.started_on,
        media_type: r.media_type,
        angle: r.angle,
        displayed: r.displayed,
      })),
      // ⚠️ Over `all`, never over the five above. See the note at the top.
      stats: statsFor(b, all),
    };
  });

  const winners = findings
    .filter((f) => f.kind === "proven_pattern")
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((f) => ({ pattern: f.label, why: f.detail, applies_to: f.applies_to }));

  const keywords = terms
    .slice()
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((t) => t.term);

  return {
    keyword: keywords[0] || null,
    keywords,
    brands: composed,
    market: marketStats(composed),
    read: run?.read || null,
    winners,
    // Everything the report will eventually read instead of `winners`. Carried
    // now so the UI rewrite is a read change rather than another storage change.
    findings: findings
      .slice()
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((f) => ({
        kind: f.kind,
        evidence_kind: f.evidence_kind,
        label: f.label,
        detail: f.detail,
        applies_to: f.applies_to,
        numerator: f.numerator,
        denominator: f.denominator,
      })),
  };
}
