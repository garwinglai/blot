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
      // it stands rather than merging `use` into it: an approved scene's fidelity
      // is the owner's decision about what to DO with the image, and it is applied
      // downstream by applyApprovedScenes. Writing a `use` here would hand the
      // model's guess an authority the owner's approval is supposed to have.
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
    // ⚠️ WHAT THE OWNER ASKED THIS PICTURE TO SHOW, IN THEIR WORDS. Set on the ads step
    // (propose_ad_angles) and quote-gated there, so it is never Blot's invention. Carried
    // here because generateOneCreative honors it LITERALLY as the scene — which is right
    // for something they asked for, and would be wrong for anything else.
    picture_direction: angle.picture_direction || null,
    // What this ad is made of (creativeTags.js): who it speaks to, its picture, how its
    // hook opens, the offer it leads with. The picture decides the generated layout
    // (techniqueFor) and the whole set is stamped on the live ad, so results pool by it.
    tags: angle.tags || null,
    // The whole ad as its concept drew it (creative/v2): picture, render route, photo prompt.
    // generateOneCreative takes the v2 road when this is here.
    design: angle.design || null,
    // Blot's grounded format pick for this angle (image | video | carousel).
    // Captured with the angle so it's surfaced in the plan/editor. The box's
    // actual media_type stays the generator default (single image); a
    // carousel / AI-video pick is a recommendation to act on, not an
    // auto-build (the generator makes single images today). A user's drop-in
    // clip still becomes a real video via its asset mime, unaffected by this.
    recommended_format: angle.recommended_format || null,
    // What each carousel card argues, in swipe order — Blot's pick, made with
    // this angle in view. Carried with the angle for the same reason the format
    // is: the build happens later and must not re-decide it. Null on single
    // images, and on a carousel where Blot had no view, in which case
    // resolveBeatSequence supplies a sensible argument.
    card_beats: Array.isArray(angle.card_beats) && angle.card_beats.length > 0
      ? angle.card_beats
      : null,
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
  const live = approvedScenes.filter((s) => s?.approved_at && s?.scene);
  const byIndex = new Map(live.map((s) => [s.ad_index, s]));
  // Which ad each reference BELONGS to, according to what the owner approved.
  // This is what tells a real drop-in apart from the duplication bug below.
  const sceneOwnerOf = new Map();
  for (const s of live) {
    if (s.reference_asset_id && !sceneOwnerOf.has(s.reference_asset_id)) {
      sceneOwnerOf.set(s.reference_asset_id, s.ad_index);
    }
  }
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
        // The shot type this ad ran in. Carried onto the creative so it lands in
        // creative_cohort_drafts alongside the asset it produced — which is the join a
        // learning pass needs to ask "which shots actually worked" instead of only
        // "which angles did", the one product_learnings can answer today.
        register: match.register || null,
        // ⚠️ AND HOW IT WAS ARRIVED AT. Added to the scene but not to the box, so the
        // conversation knew Blot had CHOSEN its shots and the creatives — the rows any
        // learning pass reads — recorded null. Half an instrument is not an instrument.
        register_source: match.register_source || null,
        /**
         * ⚠️ THE THIRD WHITELIST IN A ROW TO EAT THESE. proposeAdScenes' return and
         * normalizeScene both dropped `finish`, `type_setting` and `evidence` until
         * they were added there; this rebuilds the object field by field, so it ate
         * them anyway and the live row came back with none of the three. The two
         * comments directly above document the identical bug happening twice before.
         * Any field added to a scene has to be added in all three places or it dies
         * silently somewhere in the middle.
         */
        finish: match.finish || null,
        type_setting: match.type_setting || null,
        evidence: match.evidence || null,
        // ⚠️ THESE TWO USED TO BE DROPPED HERE, AND DROPPING THEM BROKE THE ADS.
        // They record WHICH image the owner approved this shot to copy. Losing them
        // left the box's picture-to-image binding to `asset_mapping` alone — a
        // SECOND, independent guess build_campaign makes from the same conversation.
        // The two disagreed and nothing reconciled them.
        reference_asset_id: match.reference_asset_id || null,
        fidelity: match.fidelity || null,
        // ⚠️ CARRIED, because this is the field the render reads for the words on the
        // picture. Left off, a replication falls back to the Meta copy headline and
        // the approved wording never reaches the ad — see buildCohortCreatives.
        on_image_text: match.on_image_text || null,
        // ⚠️ AND WHOSE THEY ARE. pictureWordsForBox re-checks Blot's own line against
        // the agreed hook at build time; without this flag it cannot tell that line
        // apart from one the owner typed, and would overwrite theirs.
        words_are_the_owners: match.words_are_the_owners === true,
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
    // ⚠️ THE drop_in EXEMPTION IS NARROW, AND IT USED TO BE A BLANKET.
    //
    // It was written as an early return over this whole block, which is right for
    // the case it was reasoning about — the owner shared a finished ad and asked to
    // run it as-is, so a scene has no authority over a box that renders nothing, and
    // clearing it would regenerate their own ad.
    //
    // But it also swallowed the OTHER branch, the one that clears a mapping-bound
    // image when the owner approved a from-scratch shot. Live 2026-08-14: box 1's
    // approved scene was an invented status card with no reference at all, and the
    // mapping had mis-bound another ad's reference onto it as a drop_in. The early
    // return protected that binding, so the ad shipped as a verbatim copy of a
    // different ad's reference image and the ~1,900-character shot the owner read
    // and approved was never rendered. Nothing told them; drop_in generates nothing,
    // so there was no render to look wrong.
    //
    // ⚠️ AND THE TEST IS "WHOSE IMAGE IS THIS", NOT "DOES THIS AD HAVE A REFERENCE".
    //
    // The first cut of this narrowing cleared any drop_in sitting on a from-scratch
    // approval. That fixes the bug above and breaks the ordinary case: dogfooding it
    // live, an owner said "run this creative as-is for the automation angle", the
    // scene gate drafted a picture for that ad anyway (it has no way to say "nothing
    // will be drawn here"), and the rule then threw the drop-in away and generated
    // over the creative they asked to run untouched.
    //
    // Both failures are the same question — does this image BELONG to this ad? The
    // owner's approvals answer it. An image that is another ad's approved reference
    // has been duplicated onto this box and must go. An image no other ad claims is
    // this ad's drop-in, whatever its scene text says, and is left alone.
    if (box.provided_image?.use === "drop_in") {
      const droppedIn = box.provided_image.asset_id || box.provided_image.url;
      const owner = sceneOwnerOf.get(droppedIn);
      /**
       * ⚠️⚠️ A FIDELITY IS A REPLICATION BRIEF, AND IT OUTRANKS A DROP-IN.
       *
       * `owner === b.ad_index` means THIS ad's approved scene names this image — and
       * that was being read as confirmation of the drop-in, when it is the opposite.
       * A scene carrying `fidelity` says "copy this layout and swap the brand in",
       * which is a thing to GENERATE; a drop-in renders nothing at all. The early
       * return let the drop-in win and the replicate binding below never ran.
       *
       * Live 2026-08-19, conv on plan 3dc9cfc8: the owner asked ad 1 to copy a shared
       * Lumi AI ad with Blot's branding. The scene recorded exactly that
       * (fidelity "exact"), the box stayed drop_in, and the ad shipped as the
       * UNMODIFIED competitor file — Lumi's logo, Lumi's wordmark, Lumi's tagline,
       * Lumi's blue. One approval away from paying Meta to run a competitor's
       * trademark. The owner read it as "ad 1 did not convert to Blot's branding";
       * nothing had been converted because nothing had been drawn.
       *
       * Narrow on purpose. A genuine drop-in ("run this creative as-is") still gets a
       * scene drafted for it — the scene gate has no way to say "nothing will be drawn
       * here" — but that scene carries NO fidelity, so it still returns here untouched
       * and the owner's own ad is never regenerated over.
       */
      const replicating = Boolean(match.fidelity) && droppedIn === match.reference_asset_id;
      // Not spoken for by another ad, and not a replication — a real drop-in. Renders
      // nothing, so no scene governs it, and clearing it would regenerate their own ad.
      if (!replicating && (owner === undefined || owner === b.ad_index)) return box;
      // Another ad's reference copied here, or this ad's own replication brief. Either
      // way the approved scene is what gets rendered.
      box.provided_image = null;
    }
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
