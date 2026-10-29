/**
 * Push rows — the shape the Meta push reads, built IN MEMORY from a plan's drafts.
 *
 * The push (services/meta/campaigns/push.js) takes `experiments` (one per angle, holding
 * that angle's headlines, texts, descriptions and buttons) and `generatedAds` (one per ad,
 * holding its picture and where it goes). Drafts hold the same facts per ad, so this
 * regroups them.
 *
 * ⚠️ NOTHING HERE IS SAVED. This used to be "the bridge": it wrote these rows into
 * creative_experiments + generated_ads on every push and the push read them back a few
 * lines later. The copies then outlived the push, and every later reader that looked at
 * both them and the drafts saw each launched ad twice — once with its words but "never
 * ran", once with its Meta id but no words. What an ad became on Meta is recorded once,
 * after Meta confirms it, in meta_ads.
 *
 * Ids are stable and local: `angle:<angle_id>` and `ad:<ad_index>`. The push only uses them
 * to join ads to their angle and to say which ad each Meta ad came from.
 */

import { deriveStatus } from "./cohortDraftShape";
import { getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { buildAdStrategyStamp } from "@/lib/ads/strategy/adStrategyStamp";

/** The local id the push uses for a draft creative. */
export const pushAdId = (adIndex) => `ad:${adIndex}`;

/**
 * Group the complete creatives by angle. Pure.
 *
 * @returns {{ experiments: object[], adsPerExperimentIndex: object[][] }} — parallel arrays:
 *   index i of adsPerExperimentIndex holds the ads of experiments[i].
 */
export function groupCreativesForPush(creatives, planData = null) {
  const completeCreatives = (creatives || []).filter(
    (c) => deriveStatus(c) === "complete",
  );
  if (completeCreatives.length === 0) {
    return { experiments: [], adsPerExperimentIndex: [] };
  }

  // Group by angle_id derived from angle.label (lowercased, snake-cased) or
  // angle.framework as fallback. Playbook angle keys like benefit/promo/social_proof
  // come through verbatim, custom angles get a derived slug.
  const groups = new Map();
  for (const c of completeCreatives) {
    const angleId = deriveAngleId(c.angle);
    if (!groups.has(angleId)) {
      groups.set(angleId, { angleId, angleObj: c.angle, ads: [] });
    }
    groups.get(angleId).ads.push(c);
  }

  const experiments = [];
  const adsPerExperimentIndex = [];
  for (const { angleId, angleObj, ads } of groups.values()) {
    const headlines = dedupeByText(
      ads.flatMap((c) => (c.copy?.headlines || []).map((h) => textVariant(h?.text))),
    );
    const primary_text = dedupeByText(
      ads.flatMap((c) => (c.copy?.primary_texts || []).map((p) => textVariant(p?.text))),
    );
    const descriptions = dedupeByText(
      ads.flatMap((c) => (c.copy?.descriptions || []).map((d) => textVariant(d?.text))),
    );
    const ctas = dedupeByText(ads.map((c) => textVariant(c.cta)));

    experiments.push({
      angle_id: angleId,
      headlines,
      primary_text,
      descriptions,
      ctas,
      // persona is unset in the chat-driven flow; downstream code tolerates null.
      persona_inferred: null,
      // The human-readable angle label, so the push can name ads without a lookup.
      metadata: angleObj?.label
        ? { angle_label: angleObj.label, awareness: angleObj.awareness || null }
        : null,
    });

    adsPerExperimentIndex.push(
      ads.map((c) => ({
        // ⚠️ WHICH DRAFT THIS IS. The push names every ad by it and meta_ads records it, so a
        // launched ad can always be traced to its creative. Carried on its own: it used to
        // reach the push only because the strategy stamp happens to include it, and without
        // it every ad in a launch would share name slot 0.
        ad_index: c.ad_index,
        asset_id: c.asset_id || null,
        // Which Meta ad set this ad lands in: keyed on the creative's ad set
        // (getCreativeAdSetIndex — the ad_set_index field, or a role fallback for
        // older drafts), NOT the unique ad_index. Ads sharing an ad_set_index share
        // this local id, so they group into the SAME Meta ad set (plan_data.ad_sets
        // at that position). push.js maps `local_ad_set_${i}` → the i-th Meta ad set.
        ad_set_id_local: `local_ad_set_${getCreativeAdSetIndex(c, planData)}`,
        // Per-ad Instant Form: carry the per-ad form SPEC so push can
        // create + attach a form for THIS creative's CTA. Null → push falls back
        // to the campaign default spec. lead_form_id is legacy (pre-created forms
        // on old plans); still carried so those keep working.
        lead_form_spec: c.lead_form_spec || null,
        lead_form_id: c.lead_form_id || null,
        // The ad's own Destination. Kept as written (an emptied one stays empty) so push
        // resolves it with linkFor, the same way the builder's field shows it.
        landing_url: c.landing_url ?? null,
        // The address PRINTED on the ad (Meta's link_data.caption). Null means Meta shows
        // the destination's own domain, which is the right answer for nearly every ad.
        display_link: c.display_link ?? null,
        placements: c.placements || null,
        // Carry the per-aspect image set forward so the placements work can map each
        // ratio onto Meta surfaces.
        asset_variants: c.asset_variants || null,
        // Creative format + carousel cards. Carried raw here (asset_ids not yet
        // signed); buildPushRows resolves each card's asset_id → image_url and
        // sets the primary image_url to card[0] so push's readyAds filter passes.
        media_type: c.media_type || "image",
        cards: c.media_type === "carousel" ? (c.cards || []) : null,
        // The owner's per-ad answer on Meta's "Optimize text per person". Null
        // when they haven't ruled on this ad, which is NOT off — push falls back
        // to the plan, then to the ad's own copy.
        text_placement: c.text_placement || null,
        // The owner's rename in the builder, so push sends that name instead of the automatic one.
        name_override: c.name_override || null,
        angle_id: angleId,
        /**
         * ⚠️ What this ad was betting. Recorded on meta_ads at launch — without it a live ad
         * can never be compared against the campaigns around it, and that loss is permanent
         * once the spend happens. See adStrategyStamp.
         */
        strategy_stamp: buildAdStrategyStamp({
          angle: angleObj,
          creative: c,
          offer: planData?.offer || null,
        }),
      })),
    );
  }

  return { experiments, adsPerExperimentIndex };
}

/**
 * The push's input, built from the drafts. Pure: `mediaById` is the signed media for every
 * asset the drafts reference (resolveAssetMedia), fetched by the caller.
 *
 * @returns {{ experiments: object[], generatedAds: object[] }}
 */
export function buildPushRows({ creatives, planData = null, mediaById = {} }) {
  const { experiments, adsPerExperimentIndex } = groupCreativesForPush(creatives, planData);
  const assetById = Object.fromEntries(
    Object.entries(mediaById).map(([id, m]) => [id, m?.url || null]),
  );

  const experimentRows = experiments.map((e) => ({ id: `angle:${e.angle_id}`, ...e }));
  const generatedAds = [];
  experimentRows.forEach((e, i) => {
    for (const ad of adsPerExperimentIndex[i]) {
      // Carousel: resolve each card's asset_id → signed image_url, dropping cards
      // whose image didn't resolve. The primary image_url becomes card[0]'s image
      // (the thumbnail + what push's readyAds filter checks).
      const isCarousel = ad.media_type === "carousel" && Array.isArray(ad.cards) && ad.cards.length > 0;
      const resolvedCards = isCarousel
        ? ad.cards
            .map((card) => ({
              asset_id: card.asset_id || null,
              image_url: card.asset_id ? assetById[card.asset_id] || null : null,
              headline: card.headline || null,
              description: card.description || null,
              cta: card.cta || null,
              landing_url: card.landing_url || null,
            }))
            .filter((card) => card.image_url)
        : null;

      // Media type: carousel wins; else derive from the bound asset (video vs image).
      let mediaType;
      if (isCarousel) mediaType = "carousel";
      else if (ad.asset_id) mediaType = mediaById[ad.asset_id]?.isVideo ? "video" : "image";
      else mediaType = null;

      const primaryImageUrl = isCarousel
        ? (resolvedCards[0]?.image_url || null)
        : (ad.asset_id ? assetById[ad.asset_id] || null : null);

      generatedAds.push({
        id: pushAdId(ad.ad_index),
        experiment_id: e.id,
        title: null,
        image_url: primaryImageUrl,
        status: "generated",
        metadata: {
          ad_index: ad.ad_index,
          ad_set_id_local: ad.ad_set_id_local,
          lead_form_spec: ad.lead_form_spec || null,
          lead_form_id: ad.lead_form_id || null,
          landing_url: ad.landing_url ?? null,
          display_link: ad.display_link ?? null,
          asset_id: ad.asset_id,
          angle_id: ad.angle_id,
          angle_label: e.metadata?.angle_label || null,
          placements: ad.placements,
          media_type: mediaType,
          // For a video creative, the clip URL push uploads to Meta's /advideos.
          // (image_url above also carries it so the readyAds filter passes.) Null
          // for image/carousel.
          video_url: mediaType === "video" ? primaryImageUrl : null,
          // Resolved carousel cards (image_url + copy per card) for push's
          // child_attachments builder. Null for non-carousel creatives.
          cards: resolvedCards,
          // Attach the signed URL to each ratio so the push's placement asset
          // customization can map them onto Meta surfaces without re-signing.
          asset_variants: signVariantUrls(ad.asset_variants, assetById),
          text_placement: ad.text_placement || null,
          name_override: ad.name_override || null,
          /**
           * ⚠️ The bet, spread last so it cannot be shadowed. angle_id already exists
           * above and the stamp deliberately does not carry one — the stamp's own key is
           * `angle_key`, which is stable, while `angle_id` is the paraphrase-sensitive
           * slug. Both are kept on purpose.
           */
          ...(ad.strategy_stamp || {}),
        },
        // The stamp on its own, so the launch can record it on meta_ads unmixed.
        strategy: ad.strategy_stamp || null,
      });
    }
  });

  return { experiments: experimentRows, generatedAds };
}

/** Every asset the drafts' complete creatives point at: primary, per-ratio variants, cards. */
export function pushAssetIds(creatives) {
  const ids = (creatives || [])
    .filter((c) => deriveStatus(c) === "complete")
    .flatMap((c) => [
      c.asset_id,
      ...Object.values(c.asset_variants || {}).map((v) => v?.asset_id),
      ...(c.media_type === "carousel" ? (c.cards || []).map((card) => card?.asset_id) : []),
    ]);
  return [...new Set(ids.filter((id) => typeof id === "string" && id))];
}

// ── helpers ──────────────────────────────────────────────────────────────

/**
 * Attach the signed `image_url` to each aspect-ratio variant from the batched
 * asset lookup. Keeps the original { asset_id, width, height } and adds
 * image_url (null when the asset didn't resolve). Returns null when there are
 * no variants, so the metadata shape is unchanged for single-image ads.
 */
function signVariantUrls(variants, assetById) {
  if (!variants || typeof variants !== "object") return variants || null;
  const out = {};
  for (const [ratio, v] of Object.entries(variants)) {
    if (!v || typeof v !== "object") continue;
    out[ratio] = { ...v, image_url: v.asset_id ? assetById[v.asset_id] || null : null };
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** The slug an angle is keyed by at launch (`angle_id`). Paraphrase-sensitive; prefer `angle_key`. */
export function deriveAngleId(angle) {
  if (!angle) return "unspecified";
  if (typeof angle === "string") return slug(angle);
  if (angle.id) return slug(angle.id);
  if (angle.label) return slug(angle.label);
  if (angle.framework) return slug(angle.framework);
  return "unspecified";
}

function slug(s) {
  return String(s)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function textVariant(text) {
  if (typeof text !== "string") return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  return { text: trimmed };
}

function dedupeByText(variants) {
  const seen = new Set();
  const out = [];
  for (const v of variants) {
    if (!v?.text) continue;
    if (seen.has(v.text)) continue;
    seen.add(v.text);
    out.push(v);
  }
  return out;
}
