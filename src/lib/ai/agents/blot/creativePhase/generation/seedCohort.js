/**
 * seedCreativesFromAngles — build the empty cohort boxes for an approved
 * angle set. One box per ad (angle.ad_count_in_angle ads per angle), each
 * tagged with the full angle steering so per-ad generation and the curate
 * gear read the angle off the row.
 *
 * Single source of truth for seeding, shared by:
 *   - confirm_creative_plan (seeds boxes, flips to `building`, curate gear fills)
 *   - runBatch.ensureSeed   (the generate-all / legacy batch path)
 *
 * Pure — no IO. Returns a fresh array; callers persist it.
 */

import { makeBlankCreative } from "@/lib/ads/cohortDraft/cohortDraftShape";

/**
 * Bind the user's shared images onto seeded boxes from a flat asset_mapping
 * (the one-shot build_campaign path). Each mapping entry = { ad_index, asset_id,
 * use } — carry it onto the matching box's `provided_image` so BUILDING knows to
 * use the image drop-in, copy its look, or seed a scene from it.
 *
 * `ad_index` is a HINT, not a hard bind. The LLM can't reliably compute a global
 * box position (it depends on how angles expand into boxes AFTER the tool call),
 * so a wrong index must NEVER silently lose a user's creative — that's the exact
 * trust bug this replaces (image vanishes, user gets a generated ad, and only a
 * console log knows). So we bind in two passes: honor a hint that lands on an
 * empty box, then RESCUE any unbound image onto the next open box, in order,
 * preserving its `use`. An image only becomes "unplaceable" when there are
 * genuinely more shared images than ad boxes — the caller surfaces that to the
 * user (it should not happen once build_campaign floors the ad count by the
 * distinct-asset count).
 *
 * For a drop_in the image IS the ad (generation is skipped), so which box it
 * lands on is cosmetic (the box's angle is metadata only). For seed/like_this
 * the image is the product base for whatever angle the box carries.
 *
 * Pure — clones boxes, mutates nothing. Returns { boxes, placed, unplaceable }.
 */
export function applyAssetMapping(boxes, assetMapping = [], videoAssetIds = []) {
  if (!Array.isArray(boxes) || !Array.isArray(assetMapping) || assetMapping.length === 0) {
    return { boxes, placed: [], unplaceable: [], rejectedVideos: [], unbindable: 0, duplicates: [] };
  }
  // Videos now bind as drop-in: the Meta push has a video path (buildVideoAdSpec
  // + async /advideos upload), so a clip flows through to a video_data ad instead
  // of being rejected. A video is always drop_in — you can't seed or recreate a
  // clip through the image models — so its `use` is forced regardless of the hint.
  const videoIds = new Set(videoAssetIds || []);
  // An entry is bindable if it names a library asset OR carries a resolved url.
  // The url case is a REFERENCE AD dragged in from Research: it has no `assets`
  // row by design, so build_campaign resolves its url server-side and passes it
  // here. Filtering on asset_id alone is what used to drop those entries on the
  // floor — the box then built in 'generate' mode and the user's reference was
  // silently ignored.
  //
  // ⚠️ An entry that names NEITHER is counted, not just skipped. It used to be
  // filtered away here and that was the last place a user's "copy this ad" could
  // disappear without a trace: build_campaign reported nothing, the box fell to
  // 'generate' mode, and the only evidence was the ad looking wrong. Callers now
  // get `unbindable` so they can say so. build_campaign should recover these
  // upstream — if any reach here, that recovery has a hole.
  const unbindable = assetMapping.filter((m) => m && !m.asset_id && !m.url).length;
  const entries = assetMapping
    .filter((m) => m && (m.asset_id || m.url))
    .map((m) => ({
      asset_id: m.asset_id || null,
      url: m.url || null,
      // A video can only ever be dropped in — no image model recreates a clip. For
      // everything else the `use` is the caller's decision, and an absent one is
      // NOT drop_in: publishing a file untouched is the one outcome that must be
      // asked for. Falls back to `seed`, which generates from the image rather
      // than shipping it. See proposeCreativePlan's assetMappingSchema.
      use: m.asset_id && videoIds.has(m.asset_id) ? "drop_in" : (m.use || "seed"),
      ad_index: m.ad_index,
    }));
  // ⚠️⚠️ ONE IMAGE, ONE AD — deduped here so the invalid state cannot be built.
  //
  // Entries were placed one by one with nothing checking whether an image was
  // already spoken for, so the same asset named twice landed on two ads. Live
  // 2026-08-13: one screenshot became BOTH ads of a two-ad campaign — ad 1 copying
  // its layout, ad 2 publishing it raw — so a test of two angles was two versions
  // of one picture, and the owner learns nothing from running it.
  //
  // The caller twenty lines up already knew: it builds `mappedSet` as a Set to
  // floor the ad count at DISTINCT assets. The floor said one and the binder
  // placed two. This makes them agree.
  //
  // First entry wins, because the model writes the mapping in the order it
  // reasoned about the ads. Later claims on the same image are returned as
  // `duplicates` rather than dropped — build_campaign asks which ad the owner
  // meant instead of picking one and saying nothing.
  const seenAssets = new Set();
  const duplicates = [];
  const uniqueEntries = [];
  for (const e of entries) {
    const key = e.asset_id || e.url;
    if (seenAssets.has(key)) {
      duplicates.push(key);
      continue;
    }
    seenAssets.add(key);
    uniqueEntries.push(e);
  }

  // rejectedVideos kept in the shape for callers that destructure it, but the
  // push now accepts video so nothing is rejected here.
  const rejectedVideos = [];
  if (uniqueEntries.length === 0) {
    return { boxes, placed: [], unplaceable: [], rejectedVideos, unbindable, duplicates };
  }

  const next = boxes.map((b) => ({ ...b }));
  const isEmpty = (b) => b && !b.provided_image;
  const placed = [];
  const deferred = [];

  // ⚠️⚠️ THE DEDUPE TWENTY LINES UP CANNOT SEE THE OTHER BINDER, AND THAT IS HOW
  // "one image, two ads" CAME BACK.
  //
  // seedCreativesFromAngles binds `angle.provided_image_asset_ids` onto a box
  // BEFORE this function runs, and it writes no `use`. So a mapping entry whose
  // ad_index hint is exactly RIGHT arrives to find its own target already taken —
  // by itself. Pass 1 read that as a collision and deferred it, and pass 2's rescue
  // then "saved" the image by placing a second copy on the next open box.
  //
  // Live 2026-08-14: one mapping entry, {ad_index: 0, asset_id: A, use: drop_in},
  // with angle 0 already seeded with A. Box 0 kept the seed binding and box 1 was
  // handed A as a drop_in — so ad 2 published the owner's reference for ad 1
  // verbatim, and the shot they approved for ad 2 was never rendered. A two-angle
  // test became one picture twice, which is the same outcome the entry-level dedupe
  // above was written to prevent on 2026-08-13. It just came in the other door.
  //
  // So "already bound" is two different states and only one of them is a conflict:
  // a box holding a DIFFERENT asset is a real collision and still defers, while a
  // box already holding THIS asset means the hint was right and the entry is
  // already satisfied. Nothing to place, nothing to rescue.
  const boundAsset = (b) => b?.provided_image?.asset_id || b?.provided_image?.url || null;
  const holdsSame = (b, e) => {
    const held = boundAsset(b);
    return Boolean(held) && held === (e.asset_id || e.url);
  };

  // Pass 1 — honor a valid ad_index hint when it lands on an empty box.
  for (const e of uniqueEntries) {
    const target = Number.isInteger(e.ad_index)
      ? next.find((b) => b.ad_index === e.ad_index)
      : null;
    if (target && isEmpty(target)) {
      target.provided_image = { asset_id: e.asset_id, use: e.use, ...(e.url && { url: e.url }) };
      placed.push(e.asset_id || e.url);
    } else if (target && holdsSame(target, e)) {
      // The angle seed got there first with the same image. Honour that binding as
      // it stands rather than merging the model's guessed `use` into it.
      placed.push(e.asset_id || e.url);
    } else {
      deferred.push({ asset_id: e.asset_id, url: e.url, use: e.use });
    }
  }

  // Pass 2 — rescue every unbound image onto the next open box, in order. A
  // wrong or colliding index must not drop a creative the user handed us.
  const unplaceable = [];
  for (const d of deferred) {
    // ⚠️ Same guard as pass 1, for an entry that carried NO ad_index at all. The
    // rescue exists to stop an image being lost, so an image that is already on a
    // box has nothing to be rescued from — copying it onto a second box is the
    // duplication, not the cure.
    if (next.some((b) => holdsSame(b, d))) {
      placed.push(d.asset_id || d.url);
      continue;
    }
    const open = next.find(isEmpty);
    if (open) {
      open.provided_image = { asset_id: d.asset_id, use: d.use, ...(d.url && { url: d.url }) };
      placed.push(d.asset_id || d.url);
    } else {
      unplaceable.push(d);
    }
  }

  return { boxes: next, placed, unplaceable, rejectedVideos, unbindable, duplicates };
}

/**
 * The angle as it's stored ON a box.
 *
 * Per-ad generation and the curate gear read the angle off the ROW, not off the
 * tool call, so dropping a field here silently strips a generation of its
 * buyer_reason / strategy guidance. Shared by the initial seed and by the
 * later top-up that fills an ad added after the angles were locked, so a
 * box built through either route carries identical steering.
 */
export function toBoxAngle(angle) {
  return {
    label: angle.label,
    framework: angle.framework,
    // ⚠️ THIS LINE READ `angle.awareness_level` AND THAT FIELD IS ALWAYS EMPTY.
    // angleProposalSchema carried TWO awareness fields: `awareness_level` with no
    // .describe(), which no model ever filled, and `awareness` with the long
    // guidance, which every model filled. This copied the silent one. Verified on
    // live data 2026-09-09: `awareness` populated on 11/11 drafts, and 0 of 33
    // cohort creatives carried either key. So AWARENESS_GUIDANCE, AWARENESS_CHROME,
    // frameworkForAngle and the whole awarenessShots partition ran in their
    // no-awareness default on every ad Blot has ever built. The mechanism was fully
    // built and had never once fired.
    //
    // ONE NAME NOW: `awareness`. The `awareness_level` fallback stays only on this
    // WRITE, to catch a caller still passing the retired key — every reader was
    // changed to the single name in the same commit, so nothing downstream needs a
    // double-read any more.
    awareness: angle.awareness || angle.awareness_level || null,
    angle_strategy: angle.angle_strategy,
    headline_strategy: angle.headline_strategy,
    body_framework: angle.body_framework,
    buyer_reason: angle.buyer_reason,
    // The approved hook line — the concrete opener the user signed off on.
    // The brief pass anchors each ad's hook on it; copy leads with it instead
    // of re-inventing a generic one.
    hook: angle.hook || null,
    // ⚠️ WHAT THE OWNER ASKED THIS PICTURE TO SHOW, IN THEIR WORDS, quote-gated so it is never
    // Blot's invention. The writer writes the ad around it and it is drawn as they said it
    // (writeOpenBoxes → withOwnerPicture).
    picture_direction: angle.picture_direction || null,
    // What this ad is made of (creativeTags.js): who it speaks to, its picture, how its
    // hook opens, the offer it leads with. The set is stamped on the live ad, so results pool by it.
    tags: angle.tags || null,
    // The whole ad as its concept drew it (creative/v2): picture, render route, photo prompt.
    // Only an ad with this is drawn (generateOneCreative); one without is written first.
    design: angle.design || null,
    // Blot's format pick for this angle (image | carousel; Blot makes no video yet). A carousel
    // the writer made builds as one behind CAROUSEL_ADS_ENABLED. A user's drop-in clip still
    // becomes a real video via its asset mime, unaffected by this.
    recommended_format: angle.recommended_format || null,
  };
}

export function seedCreativesFromAngles({ angles, planLandingUrl = null, visionByAssetId = {} }) {
  const seeded = [];
  let idx = 0;
  for (const angle of angles || []) {
    const perAngle = Number.isInteger(angle?.ad_count_in_angle) ? angle.ad_count_in_angle : 0;
    const assignedIds = Array.isArray(angle?.provided_image_asset_ids)
      ? angle.provided_image_asset_ids
      : [];
    for (let i = 0; i < perAngle; i++) {
      const blank = makeBlankCreative({
        ad_index: idx,
        ad_set_role: "cold",
        landing_url: planLandingUrl,
      });
      blank.angle = toBoxAngle(angle);
      // Bind the user's shared image earmarked for this ad (i-th image assigned
      // to this angle), if any. ad_ready comes from the vision catalog so
      // BUILDING knows to use it as-is vs generate from it.
      const assignedAssetId = assignedIds[i];
      if (assignedAssetId) {
        blank.provided_image = {
          asset_id: assignedAssetId,
          ad_ready: visionByAssetId[assignedAssetId]?.ad_ready === true,
        };
      }
      seeded.push(blank);
      idx++;
    }
  }
  return seeded;
}
