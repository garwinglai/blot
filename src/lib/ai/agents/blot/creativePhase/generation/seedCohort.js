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

  // Pass 1 — honor a valid ad_index hint when it lands on an empty box.
  for (const e of uniqueEntries) {
    const target = Number.isInteger(e.ad_index)
      ? next.find((b) => b.ad_index === e.ad_index)
      : null;
    if (target && isEmpty(target)) {
      target.provided_image = { asset_id: e.asset_id, use: e.use, ...(e.url && { url: e.url }) };
      placed.push(e.asset_id || e.url);
    } else {
      deferred.push({ asset_id: e.asset_id, url: e.url, use: e.use });
    }
  }

  // Pass 2 — rescue every unbound image onto the next open box, in order. A
  // wrong or colliding index must not drop a creative the user handed us.
  const unplaceable = [];
  for (const d of deferred) {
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
    awareness_level: angle.awareness_level,
    angle_strategy: angle.angle_strategy,
    headline_strategy: angle.headline_strategy,
    body_framework: angle.body_framework,
    buyer_reason: angle.buyer_reason,
    // The approved hook line — the concrete opener the user signed off on.
    // The brief pass anchors each ad's hook on it; copy leads with it instead
    // of re-inventing a generic one.
    hook: angle.hook || null,
    // Blot's grounded format pick for this angle (image | video | carousel).
    // Captured with the angle so it's surfaced in the plan/editor. The box's
    // actual media_type stays the generator default (single image); a
    // carousel / AI-video pick is a recommendation to act on, not an
    // auto-build (the generator makes single images today). A user's drop-in
    // clip still becomes a real video via its asset mime, unaffected by this.
    recommended_format: angle.recommended_format || null,
  };
}

/**
 * Carry the owner-approved image prompts from the conversation onto the seeded
 * boxes (issue #8).
 *
 * The approval beat runs during PLANNING, before this plan row or cohort exists, so
 * the approved scenes park on `conversations.metadata`. This is the transfer — the
 * same shape as applyAssetMapping turning an asset_mapping entry into
 * `provided_image`. From here `generateOneCreative` reads `box.approved_scene` and
 * renders that text verbatim instead of art-directing a fresh one.
 *
 * Matched by ad_index. A box with no approved scene keeps `approved_scene: null`,
 * and the builder treats that as an error rather than quietly inventing a picture —
 * an unapproved render is the exact thing this whole path exists to prevent.
 *
 * Pure — clones boxes, mutates nothing.
 */
export function applyApprovedScenes(boxes, approvedScenes = []) {
  if (!Array.isArray(boxes) || !Array.isArray(approvedScenes) || approvedScenes.length === 0) {
    return { boxes, applied: 0, missing: (boxes || []).map((b) => b?.ad_index).filter((i) => Number.isInteger(i)) };
  }
  // Only APPROVED scenes transfer. A draft the owner never said go to is not
  // consent, and propose_ad_scenes parks drafts in the same place.
  const byIndex = new Map(
    approvedScenes.filter((s) => s?.approved_at && s?.scene).map((s) => [s.ad_index, s]),
  );
  let applied = 0;
  const missing = [];
  const next = boxes.map((b) => {
    const match = byIndex.get(b?.ad_index);
    if (!match) {
      if (Number.isInteger(b?.ad_index)) missing.push(b.ad_index);
      return { ...b, approved_scene: null };
    }
    applied += 1;
    const box = {
      ...b,
      approved_scene: {
        scene: match.scene,
        angle_hash: match.angle_hash || null,
        approved_at: match.approved_at,
        source: match.source || "blot",
        // ⚠️ THESE TWO USED TO BE DROPPED HERE, AND DROPPING THEM BROKE THE ADS.
        // They record WHICH image the owner approved this shot to copy. Losing them
        // left the box's picture-to-image binding to `asset_mapping` alone — a
        // SECOND, independent guess build_campaign makes from the same conversation.
        // The two disagreed and nothing reconciled them.
        reference_asset_id: match.reference_asset_id || null,
        fidelity: match.fidelity || null,
      },
    };

    // ⚠️⚠️ THE APPROVED SCENE IS THE AUTHORITY ON WHAT THIS BOX COPIES.
    //
    // Dogfooded 2026-08-13, three ads, two shared references, pairing confirmed in
    // chat and stored correctly on the conversation. The build still came back wrong,
    // because asset_mapping had guessed a different pairing and won:
    //   box 0 — scene said "copy your shared ad exactly", provided_image was NULL
    //   box 1 — scene said copy the Okara ad, provided_image was the OTHER reference
    // Box 0 is the instructive one. Its prompt told the image model to reproduce a
    // reference's exact layout while handing it no reference at all, so the model had
    // "Blot" and "exact layout" and nothing else — and invented an art brand:
    // "MAKE YOUR MARK. Creativity, uncontained." A different company, in a paid ad.
    //
    // So the reconciliation is not a preference, it is which decision is real. The
    // scene reference is what the owner read back and approved. asset_mapping is the
    // model's second attempt at the same question, made later and shown to nobody.
    // Approval wins, and it wins in BOTH directions: an approved reference is bound
    // even when the mapping missed it, and a mapping-bound image is cleared when the
    // owner approved a from-scratch shot for that ad — otherwise the box replicates
    // an image against a scene that describes something else.
    //
    // drop_in is exempt on purpose. It renders nothing (see resolveBoxMode), so a
    // scene has no authority over it; clearing it would regenerate the owner's own
    // finished ad, which is the exact opposite of what drop_in means.
    if (box.provided_image?.use === "drop_in") return box;
    if (match.reference_asset_id) {
      box.provided_image = {
        asset_id: match.reference_asset_id,
        // The vocabulary resolveBoxMode reads. "exact" keeps the reference's layout
        // and swaps the brand and words; "inspired" restages the idea in its style.
        use: match.fidelity === "exact" ? "replicate" : "like_this",
      };
    } else if (box.provided_image) {
      box.provided_image = null;
    }
    return box;
  });
  return { boxes: next, applied, missing };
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
