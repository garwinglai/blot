/**
 * A finished research payload, taken apart into the rows that store it.
 *
 * ⚠️ PURE, AND THAT IS WHY IT IS ITS OWN FILE. Every decision here is about
 * which ad becomes which row, and every one of them is wrong in a way that
 * looks fine: a library ad written as displayed, a brand's ads attached to the
 * wrong page_id, an angle label surviving onto an ad nobody tagged. None of it
 * throws. Testing it needs no database.
 *
 * ⚠️ THE DISPLAYED FIVE AND THE REST ARE THE SAME TABLE, SEPARATED BY A FLAG.
 * `relevantFirst` picks five ads to show out of the thirty fetchAdvertiserAds
 * returned, and the other twenty-five used to be dropped on the floor — with
 * their launch dates, which is the only reason the report cannot draw creative
 * cadence. They are rows now, `displayed = false`, carrying the fields a chart
 * needs and nothing else.
 *
 * ⚠️ A LIBRARY AD IS NOT MIRRORED. Mirroring is per displayed ad because thirty
 * posters across five rivals is 150 uploads on a run somebody is waiting on, and
 * nothing renders a library ad. What is wanted from it is the date.
 */

import { deriveFindings } from "@/lib/ads/research/researchFindings";

/** UTC midnight, because `started_on` is a date and Date.parse should not guess. */
const startedOn = (ad) => {
  const raw = String(ad?.ad_delivery_start_time || "");
  const day = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
};

const MEDIA = new Set(["video", "image", "carousel"]);
/** Mirrors the check constraint on competitor_research_ads.offer_kinds. */
const OFFER_KINDS = new Set([
  "discount", "price", "guarantee", "deadline",
  "free_shipping", "credential", "proof", "bundle",
]);
const trim = (v, max) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s.slice(0, max) : null;
};

/**
 * One ad row.
 *
 * ⚠️ RETURNS NULL RATHER THAN A ROW THE CHECK CONSTRAINTS WILL REJECT. An ad
 * with no id, no parseable start date or a media_type outside the three the
 * column allows would fail the whole insert and take the run's other ads with
 * it. Dropping the one ad is the cheaper loss, and it is logged by the caller.
 */
export function adRow({ runId, brandId, userId, ad, displayed }) {
  const meta_ad_id = trim(ad?.id, 64);
  const started_on = startedOn(ad);
  const media_type = MEDIA.has(ad?.media_type)
    ? ad.media_type
    : (ad?.creative_video_url ? "video" : "image");
  if (!meta_ad_id || !started_on) return null;

  const variations = Number.parseInt(ad?.variations, 10);

  return {
    run_id: runId,
    brand_id: brandId,
    user_id: userId,
    meta_ad_id,
    started_on,
    is_active: ad?.is_active !== false,
    media_type,
    variations: Number.isFinite(variations) && variations >= 0 ? variations : null,
    // A library ad carries dates and format; the copy comes free when we have it
    // and is worth keeping for angle work that has not been built yet.
    body: trim(ad?.ad_creative_bodies?.[0], 4000),
    headline: trim(ad?.ad_creative_link_titles?.[0], 500),
    cta_text: trim(ad?.cta_text, 120),
    // Lowercased here, because the provider returns it in caps and the brand
    // level copy is already normalized. Two spellings of one domain is two
    // domains to anything that groups by it.
    link_domain: trim(ad?.link_domain, 253)?.toLowerCase() || null,
    link_url: trim(ad?.link_url, 2000),
    snapshot_url: trim(ad?.ad_snapshot_url, 2000),
    thumb_url: trim(ad?.creative_thumb_url, 2000),
    thumb_path: trim(ad?.creative_thumb_path, 1000),
    video_url: trim(ad?.creative_video_url, 2000),
    platforms: Array.isArray(ad?.publisher_platforms)
      ? ad.publisher_platforms.filter((p) => typeof p === "string")
      : [],
    angle: trim(ad?.angle, 120),
    hook: trim(ad?.hook, 120),
    offer: trim(ad?.offer, 300),
    // ⚠️ FILTERED TO THE VOCABULARY THE COLUMN ALLOWS. A kind outside the check
    // constraint fails the whole batch insert, taking the run's other ads with
    // it, so an unknown label is dropped rather than written.
    offer_kinds: (Array.isArray(ad?.offer_kinds) ? ad.offer_kinds : [])
      .filter((k) => OFFER_KINDS.has(k)),
    displayed: Boolean(displayed),
  };
}

/**
 * Every row a stored run needs, from the payload researchCompetitors returned.
 *
 * ⚠️ BRAND IDS ARE MINTED HERE, NOT READ BACK FROM AN INSERT. The ads reference
 * their brand, so a round trip to learn the generated ids would put a second
 * network call between two writes that belong in one batch. Minting them up
 * front makes the whole set insertable in one pass per table.
 *
 * @param {Object} args
 * @param {string} args.runId
 * @param {string} args.userId
 * @param {Object} args.research — { brands, keywords, terms, libraries, winners }
 * @param {() => string} [args.newId] — injectable for deterministic tests
 * @returns {{terms: Array, brands: Array, ads: Array, findings: Array, dropped: number}}
 */
export function rowsFromResearch({ runId, userId, research, newId = () => crypto.randomUUID() }) {
  const out = { terms: [], brands: [], ads: [], findings: [], dropped: 0 };
  if (!research) return out;

  // Terms. The engine may hand over rich terms (round, source, yield) or the
  // bare string list older callers still produce.
  const rich = Array.isArray(research.terms) ? research.terms : null;
  const bare = Array.isArray(research.keywords) ? research.keywords : [];
  const termList = rich || bare.map((term) => ({ term }));
  const seenTerm = new Set();
  termList.forEach((t, i) => {
    const term = trim(typeof t === "string" ? t : t?.term, 200);
    // The unique index is (run_id, term); a duplicate in one payload would
    // abort the batch rather than be ignored.
    if (!term || seenTerm.has(term.toLowerCase())) return;
    seenTerm.add(term.toLowerCase());
    out.terms.push({
      run_id: runId,
      user_id: userId,
      term,
      round: Number.isInteger(t?.round) ? t.round : null,
      source: ["model", "owner", "fallback"].includes(t?.source) ? t.source : "unknown",
      ads_returned: Number.isInteger(t?.ads_returned) ? t.ads_returned : 0,
      position: i,
    });
  });

  // Libraries arrive keyed by page, holding only the ads NOT on screen.
  const libraries = new Map(
    (Array.isArray(research.libraries) ? research.libraries : [])
      .filter((l) => l?.page_id)
      .map((l) => [String(l.page_id), Array.isArray(l.ads) ? l.ads : []]),
  );

  (Array.isArray(research.brands) ? research.brands : []).forEach((b, i) => {
    const page_id = trim(b?.page_id, 64);
    const page_name = trim(b?.page_name, 200);
    if (!page_id || !page_name) return;

    const brandId = newId();
    out.brands.push({
      id: brandId,
      run_id: runId,
      user_id: userId,
      page_id,
      page_name,
      link_domain: trim(b?.link_domain, 253)?.toLowerCase() || null,
      page_url: trim(b?.page_url, 2000),
      status: "kept",
      discard_reason: null,
      // Written once the pick classifies rivals. The column exists so Phase 1
      // has somewhere to put it rather than a jsonb key to migrate later.
      peer_class: null,
      found_by_term: trim(b?.found_by_term, 200),
      live_ad_count: Number.isInteger(b?.ad_count) ? b.ad_count : (b?.ads?.length || 0),
      position: i,
    });

    const shown = new Set();
    for (const ad of Array.isArray(b?.ads) ? b.ads : []) {
      const row = adRow({ runId, brandId, userId, ad, displayed: true });
      if (!row) { out.dropped += 1; continue; }
      // Meta can return one ad twice across a brand's pages; the unique index
      // would abort the batch rather than skip it.
      if (shown.has(row.meta_ad_id)) continue;
      shown.add(row.meta_ad_id);
      out.ads.push(row);
    }

    for (const ad of libraries.get(page_id) || []) {
      const row = adRow({ runId, brandId, userId, ad, displayed: false });
      if (!row) { out.dropped += 1; continue; }
      if (shown.has(row.meta_ad_id)) continue;
      shown.add(row.meta_ad_id);
      out.ads.push(row);
    }
  });

  /**
   * ⚠️ THE ADVERTISERS THE RUN FOUND AND DID NOT SHOW, WHICH WAS NEVER STORED.
   * `discard_reason` sat on this table unwritten through 34 brand rows, so the
   * only answer to "why did 70 of 71 advertisers not make it" lived in a
   * terminal. These rows carry no ads on purpose — a name, a count, the term
   * that surfaced them and the stage that dropped them is the whole diagnosis.
   *
   * ⚠️ AND THEY CANNOT COLLIDE WITH A KEPT BRAND. The unique index is
   * (run_id, page_id); an advertiser that was dropped at one gate and kept
   * elsewhere would abort the batch, so anything already written wins.
   */
  const keptPages = new Set(out.brands.map((b) => b.page_id));
  (Array.isArray(research.discarded) ? research.discarded : []).forEach((d, i) => {
    const page_id = trim(d?.page_id, 64);
    const page_name = trim(d?.page_name, 200);
    const reason = trim(d?.discard_reason, 40);
    // The check constraint pairs them: a discarded row MUST name a reason.
    if (!page_id || !page_name || !reason || keptPages.has(page_id)) return;
    keptPages.add(page_id);
    out.brands.push({
      id: newId(),
      run_id: runId,
      user_id: userId,
      page_id,
      page_name,
      link_domain: trim(d?.link_domain, 253)?.toLowerCase() || null,
      page_url: null,
      status: "discarded",
      discard_reason: reason,
      peer_class: null,
      found_by_term: trim(d?.found_by_term, 200),
      live_ad_count: Number.isInteger(d?.ad_count) ? d.ad_count : 0,
      // ⚠️ AFTER EVERY KEPT BRAND. `position` orders the report, and a discard
      // has no place in it — researchPayload filters them out, but a shared
      // sequence means a future reader cannot accidentally interleave them.
      position: 1000 + i,
    });
  });

  // `winners` were always a model's read of a pattern, never a count.
  (Array.isArray(research.winners) ? research.winners : []).forEach((w) => {
    const label = trim(w?.pattern, 300);
    if (!label) return;
    out.findings.push({
      run_id: runId,
      user_id: userId,
      kind: "proven_pattern",
      evidence_kind: "read",
      label,
      detail: trim(w?.why, 2000),
      applies_to: trim(w?.applies_to, 2000),
      numerator: null,
      denominator: null,
      brand_id: null,
      position: out.findings.length,
    });
  });

  /**
   * ⚠️ DERIVED FROM THE ROWS, NOT FROM THE PAYLOAD, so every count is over
   * exactly what was stored. Counting the payload would count ads adRow has
   * just rejected, and the report would cite a denominator nothing on the page
   * adds up to.
   *
   * ⚠️ AND APPENDED AFTER THE WINNERS, so `position` keeps the model's patterns
   * where the report already reads them from.
   */
  for (const f of deriveFindings(out.brands, out.ads, {
    candidatesFound: Number.isInteger(research.candidates_found) ? research.candidates_found : null,
  })) {
    out.findings.push({
      ...f,
      run_id: runId,
      user_id: userId,
      brand_id: null,
      position: out.findings.length,
    });
  }

  return out;
}
