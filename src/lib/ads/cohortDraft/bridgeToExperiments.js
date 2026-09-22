/**
 * Bridge — synthesizes creative_experiments + generated_ads from a complete
 * creative_cohort_drafts row. Runs at approve-creatives time so the Meta push
 * pipeline (which still reads experiments + generated_ads) sees rows shaped
 * exactly like the legacy LLM-generated path produced.
 *
 * Why this exists:
 *   - cohort_drafts is the chat-driven editor's source of truth (one row per ad)
 *   - Meta push reads creative_experiments (one row per angle, aggregating
 *     headlines/primary_text/descriptions/ctas across ads in that angle)
 *     joined to generated_ads (one row per ad with image_url + experiment_id)
 *   - This bridge converts the former into the latter shape so push works
 *     unchanged
 *
 * Idempotency: deletes any existing experiments + generated_ads for the plan
 * before re-inserting. Re-approving creatives (user edits after first approve
 * then re-approves) gets a clean rebuild rather than orphaned rows.
 *
 * Pure as possible:
 *   - bridgeCohortToRows(): pure transform (no I/O) → { experiments, ads }
 *   - persistBridge(): the side-effectful wrapper that calls supabase
 */

import { deriveStatus } from "./cohortDraftShape";
import { getCreativeAdSetIndex } from "@/lib/ads/plan/adSetAccessors";
import { resolveAssetMedia } from "@/services/assets/resolveAssetUrls";
import { buildAdStrategyStamp } from "@/lib/ads/strategy/adStrategyStamp";

/**
 * Group cohort creatives by angle and build the experiment + generated-ad
 * row shapes the legacy pipeline expects. Pure — same input always produces
 * same output. Does NOT call the DB.
 *
 * Returns:
 *   {
 *     experiments: [{ angle_id, headlines[], primary_text[], descriptions[], ctas[], persona_inferred }],
 *     adsPerExperimentIndex: [[{ asset_id, ad_set_id_local, placements, angle_id }, ...], ...],
 *   }
 *
 * adsPerExperimentIndex is parallel to experiments — index i in experiments
 * corresponds to the ads at index i in adsPerExperimentIndex. The caller
 * inserts experiments first to get IDs, then maps those IDs onto the ads
 * before inserting generated_ads.
 */
export function bridgeCohortToRows(creatives, planData = null) {
  const completeCreatives = (creatives || []).filter(
    (c) => deriveStatus(c) === "complete",
  );
  if (completeCreatives.length === 0) {
    return { experiments: [], adsPerExperimentIndex: [] };
  }

  // Group by angle_id derived from angle.label (lowercased, snake-cased) or
  // angle.framework as fallback. The angle_id slot on creative_experiments
  // is a free-string today — playbook angle keys like benefit/promo/social_proof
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
      // Stash the human-readable angle label on metadata so downstream reads
      // (push, analysis) can render it without a join.
      metadata: angleObj?.label
        ? { angle_label: angleObj.label, awareness: angleObj.awareness || null }
        : null,
    });

    adsPerExperimentIndex.push(
      ads.map((c) => ({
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
        placements: c.placements || null,
        // Carry the per-aspect image set forward so the upcoming placements work
        // can map each ratio onto Meta surfaces. Push still ships the primary
        // (1:1) asset_id today — variants are recorded, not yet wired to Meta.
        asset_variants: c.asset_variants || null,
        // Creative format + carousel cards. Carried raw here (asset_ids not yet
        // signed); persistBridge resolves each card's asset_id → image_url and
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
         * ⚠️ What this ad was betting. Carried here so persistBridge can put it on the
         * row — without it a live ad can never be compared against the campaigns around
         * it, and that loss is permanent once the spend happens. See adStrategyStamp.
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
 * Persist the bridge output. Idempotent — deletes any prior experiments +
 * generated_ads for this plan first, then inserts fresh rows. Reads asset
 * URLs from the `assets` table in a single batched lookup so generated_ads
 * carry the canonical image_url that push.js streams into Meta.
 *
 * @returns {Promise<{ experiment_count: number, ad_count: number }>}
 */
export async function persistBridge({ supabase, userId, planId, creatives, planData = null }) {
  const { experiments, adsPerExperimentIndex } = bridgeCohortToRows(creatives, planData);
  if (experiments.length === 0) {
    return { experiment_count: 0, ad_count: 0 };
  }

  // 1. Wipe prior experiments + generated_ads for this plan (re-approve case).
  //    generated_ads has no plan_id — it links to a plan only through
  //    experiment_id. Resolve the plan's experiment ids first, delete the
  //    child ads, then the experiments. Errors are fatal: a silent wipe
  //    failure would accumulate duplicate rows on every re-approve.
  const { data: priorExps = [], error: priorErr } = await supabase
    .from("creative_experiments")
    .select("id")
    .eq("plan_id", planId)
    .eq("user_id", userId);
  if (priorErr) throw new Error(`prior experiments lookup failed: ${priorErr.message}`);
  const priorExpIds = (priorExps || []).map((e) => e.id);
  if (priorExpIds.length > 0) {
    const { error: adDelErr } = await supabase
      .from("generated_ads")
      .delete()
      .in("experiment_id", priorExpIds)
      .eq("user_id", userId);
    if (adDelErr) throw new Error(`generated_ads wipe failed: ${adDelErr.message}`);
  }
  const { error: expDelErr } = await supabase
    .from("creative_experiments")
    .delete()
    .eq("plan_id", planId)
    .eq("user_id", userId);
  if (expDelErr) throw new Error(`experiments wipe failed: ${expDelErr.message}`);

  // 2. Resolve asset_ids → image_url for every ad that references one. One
  //    batched select; map by id for lookup.
  //
  //    The "assets" bucket is PRIVATE, so a public URL 400s when Meta tries to
  //    download it at creative-create time ("Image Wasn't Downloaded", subcode
  //    3858258) — which silently drops every ad while the campaign + ad set
  //    still create. A SIGNED url carries a token that grants Meta the fetch.
  //    Long TTL (the bridge re-runs on every push, so these are always fresh,
  //    but the margin covers a delayed retry). resolveAssetMedia sets the TTL
  //    at one year, matching resolveProductImages / buildBrandKit.
  // Collect the primary asset_id AND every per-ratio variant asset_id so Meta
  // gets a signed URL for each aspect. Placement asset customization (in push)
  // serves the 4:5 to feeds and the 9:16 to Stories/Reels, so those variants
  // need resolvable URLs too — not just the 1:1 primary.
  const flatAds = adsPerExperimentIndex.flat();
  const assetIds = [
    ...new Set(
      flatAds
        .flatMap((a) => [
          a.asset_id,
          ...Object.values(a.asset_variants || {}).map((v) => v?.asset_id),
          // Carousel card images need signed URLs too — each card is its own
          // Meta child_attachment image.
          ...((a.cards || []).map((card) => card?.asset_id)),
        ])
        .filter((id) => typeof id === "string" && id),
    ),
  ];
  // Signed URL + media type per asset. resolveAssetMedia is bucket-aware (videos
  // live in a separate bucket) and carries mime through — without the type, a
  // video reaches the image-only Meta push and is either dropped silently or
  // POSTed to /adimages as bogus image bytes.
  let mediaById = {};
  if (assetIds.length > 0) {
    mediaById = await resolveAssetMedia(supabase, userId, assetIds);
  }
  const assetById = Object.fromEntries(
    Object.entries(mediaById).map(([id, m]) => [id, m.url]),
  );

  // 3. Insert experiments first, capturing the new IDs.
  const expRows = experiments.map((e) => ({
    user_id: userId,
    plan_id: planId,
    angle_id: e.angle_id,
    headlines: e.headlines,
    primary_text: e.primary_text,
    descriptions: e.descriptions,
    ctas: e.ctas,
    persona_inferred: e.persona_inferred,
    status: "proposed",
  }));
  const { data: insertedExperiments = [], error: expErr } = await supabase
    .from("creative_experiments")
    .insert(expRows)
    .select("id, angle_id");
  if (expErr) throw new Error(`experiments insert failed: ${expErr.message}`);

  // experiments returned in insert order; map angle_id → id.
  const expIdByAngle = {};
  for (const row of insertedExperiments) expIdByAngle[row.angle_id] = row.id;

  // 4. Insert generated_ads with experiment_id resolved.
  const adRows = [];
  experiments.forEach((e, i) => {
    const experimentId = expIdByAngle[e.angle_id];
    if (!experimentId) return;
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

      // Media type: carousel wins; else derive from the bound asset (video vs
      // image). Lives in metadata, not a column, to avoid a migration.
      let mediaType;
      if (isCarousel) mediaType = "carousel";
      else if (ad.asset_id) mediaType = mediaById[ad.asset_id]?.isVideo ? "video" : "image";
      else mediaType = null;

      const primaryImageUrl = isCarousel
        ? (resolvedCards[0]?.image_url || null)
        : (ad.asset_id ? assetById[ad.asset_id] || null : null);

      adRows.push({
        user_id: userId,
        experiment_id: experimentId,
        image_url: primaryImageUrl,
        status: "generated",
        metadata: {
          ad_set_id_local: ad.ad_set_id_local,
          lead_form_spec: ad.lead_form_spec || null,
          lead_form_id: ad.lead_form_id || null,
          landing_url: ad.landing_url ?? null,
          // The address PRINTED on the ad (Meta's link_data.caption). Null means Meta shows
          // the destination's own domain, which is the right answer for nearly every ad.
          display_link: ad.display_link ?? null,
          asset_id: ad.asset_id,
          angle_id: ad.angle_id,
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
          source: "cohort_bridge",
          /**
           * ⚠️ The bet, spread last so it cannot be shadowed. angle_id already exists
           * above and the stamp deliberately does not carry one — the stamp's own key is
           * `angle_key`, which is stable, while `angle_id` is the paraphrase-sensitive
           * slug kept for the existing join. Both are kept on purpose.
           */
          ...(ad.strategy_stamp || {}),
        },
      });
    }
  });

  if (adRows.length === 0) {
    return { experiment_count: insertedExperiments.length, ad_count: 0 };
  }
  const { error: adErr } = await supabase.from("generated_ads").insert(adRows);
  if (adErr) throw new Error(`generated_ads insert failed: ${adErr.message}`);

  return { experiment_count: insertedExperiments.length, ad_count: adRows.length };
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

function deriveAngleId(angle) {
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
