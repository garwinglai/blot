/**
 * buildCohortCreatives — the unified creative build orchestrator.
 *
 * The generalization of the generate-all gear (generate_remaining_creatives):
 * fill EVERY open cohort box in one motion after the user confirms the plan,
 * so the whole campaign — brief + every creative — is built from a single yes.
 *
 * Division of labor (CLAUDE.md "deterministic over AI", BLOT-ADAPTIVE-CAMPAIGN-BUILD §1):
 * this orchestrator is a COURIER, not an author. Every creative brief — the
 * angle, the copy, the art direction — is written by the LLM upstream (in the
 * gather conversation and carried on each box's `angle`). This module only
 * executes those briefs: resolve each box's mode, generate image+copy via the
 * shared engine, bind the result, report progress. No strategy lives here.
 *
 * Three things it does that the old sequential loop didn't:
 *   1. NO pre-approved-seed requirement. It builds the first boxes too, from the
 *      product image (generateOneCreative's own fallback). Style-seeds from
 *      approved boxes when any exist, so a partial re-run still matches taste.
 *   2. Per-box provided-image modes — the "drop in the user's own creatives"
 *      path. A box earmarked with an ad-ready image is bound as-is (no Fal); a
 *      box with a plain product photo generates from THAT image as the seed.
 *   3. Bounded-concurrency fan-out instead of a serial for-loop, so wall-clock
 *      is ~the slowest ad, not the sum. Each box is written as it lands.
 *
 * Resumable by contract: it writes each box independently (re-load + bind by
 * ad_index so concurrent edits aren't clobbered) and never touches a box that
 * fails, so re-calling fills only whatever is still open. Lifecycle framing
 * (status flip, completion message) belongs to the CALLER — this owns only the
 * row-level fill + per-box progress.
 */

import { deriveStatus, applyBind } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateOneCreative } from "./generateOneCreative";
import { generateCarouselCards } from "./generateCarouselCards";
import { generateProductMotionVideo } from "./generateProductMotionVideo";
import { isCarouselGenEnabled, isAiMotionEnabled } from "../flag";
import { planCohortVisualDirections, isCohortDiversityEnabled } from "./planCohortVisualDirections";
import { copyFromGeneratedAd } from "./buildCreativeContext";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { getPlanProduct } from "@/lib/ads/plan/planAccessors";
import { loadDraft, writeDraft, patchPhaseState } from "../tools/sharedHelpers";
import { logEvent } from "@/lib/utils/eventLog";

// How many creatives to generate at once. Image gen is nano-banana
// image-to-image (60-120s each) and hits Fal + memory, so we cap the fan-out
// rather than firing all N. 3 collapses wall-clock for a typical 4-6 ad cohort
// while staying gentle on rate limits. Env override for tuning without a deploy.
const DEFAULT_CONCURRENCY = (() => {
  const n = Number(process.env.BLOT_CREATIVE_BUILD_CONCURRENCY);
  return Number.isInteger(n) && n >= 1 && n <= 8 ? n : 3;
})();

/**
 * Run `worker` over `items` with at most `concurrency` in flight at once.
 * Pure control-flow helper — results are index-aligned to `items`. A worker
 * that throws rejects the pool, so callers must make their worker total
 * (catch its own errors and return a result). Kept exported for unit tests.
 */
export async function runPool(items, worker, concurrency = DEFAULT_CONCURRENCY) {
  const list = Array.isArray(items) ? items : [];
  const results = new Array(list.length);
  let next = 0;
  const width = Math.max(1, Math.min(concurrency, list.length || 1));
  const runners = Array.from({ length: width }, async () => {
    while (next < list.length) {
      const idx = next++;
      results[idx] = await worker(list[idx], idx);
    }
  });
  await Promise.all(runners);
  return results;
}

/**
 * Resolve how a single box should be built from the user's shared image (if any).
 * Intent comes from `provided_image.use` (the one-shot build_campaign path) and
 * falls back to `ad_ready` (the multi-turn vision-classified path):
 *   - drop_in / ad_ready → 'as_is'     (skip Fal, use the image exactly, write copy)
 *   - like_this          → 'reference' (recreate the image's look around the product)
 *   - seed / plain       → 'seed'      (generate a new scene from that image)
 *   - nothing earmarked  → 'generate'  (product image / approved-style seed)
 * Pure — no IO. `urlByAssetId` maps the box's provided asset_id to a URL.
 * For 'reference', the image is the STYLE source (referenceUrl), not the product —
 * the real product is resolved downstream, so seedUrls stays null.
 */
export function resolveBoxMode(box, urlByAssetId = {}) {
  const provided = box?.provided_image || null;
  const providedUrl = provided?.asset_id ? urlByAssetId[provided.asset_id] || null : null;
  if (provided && providedUrl) {
    const use = provided.use || (provided.ad_ready === true ? "drop_in" : "seed");
    if (use === "drop_in") return { mode: "as_is", seedUrls: [providedUrl], referenceUrl: null };
    if (use === "like_this") return { mode: "reference", seedUrls: null, referenceUrl: providedUrl };
    return { mode: "seed", seedUrls: [providedUrl], referenceUrl: null };
  }
  return { mode: "generate", seedUrls: null, referenceUrl: null };
}

/**
 * Fill every open box in the plan's cohort. Returns { filled, requested,
 * failures }. Caller owns status transitions + the completion message.
 *
 * @param {Object} args
 * @param {Object} args.ctx        - runtime ctx (imageModel, meters, etc.)
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.planId
 * @param {Object} args.plan       - campaign_plans row ({ plan_data, ... })
 * @param {Object} [args.product]  - plan_data.product convenience
 * @param {string} [args.styleNote]
 * @param {number} [args.concurrency]
 */
export async function buildCohortCreatives({
  ctx,
  supabase,
  userId,
  planId,
  plan,
  product = null,
  styleNote = null,
  concurrency = DEFAULT_CONCURRENCY,
}) {
  const resolvedProduct = product || plan?.plan_data?.product || null;

  const { creatives } = await loadDraft(supabase, userId, planId);
  const openBoxes = (creatives || []).filter((c) => deriveStatus(c) !== "complete");
  if (openBoxes.length === 0) {
    return { filled: 0, requested: 0, failures: 0, nothing_to_do: true };
  }

  // Resolve every asset URL we might need in ONE batch:
  //   - the style seed from already-approved boxes (carries the blessed look)
  //   - each open box's own earmarked provided image (drop-in / seed)
  const approvedAssetIds = [
    ...new Set(
      (creatives || [])
        .filter((c) => deriveStatus(c) === "complete" && c.asset_id)
        .map((c) => c.asset_id),
    ),
  ];
  const providedAssetIds = [
    ...new Set(openBoxes.map((b) => b?.provided_image?.asset_id).filter(Boolean)),
  ];
  const urlByAssetId = await resolveAssetUrls(supabase, userId, [
    ...approvedAssetIds,
    ...providedAssetIds,
  ]);
  const approvedSeedUrls = approvedAssetIds.map((id) => urlByAssetId[id]).filter(Boolean);

  // Build the (expensive) brand/anchor copy context once and reuse it across
  // every box — same optimization the serial loop used.
  const brandKit = await buildBrandKit(supabase, userId);
  const creativeCtx = await buildCreativePhaseContext({
    supabase,
    userId,
    brandKit,
    plan,
    product: resolvedProduct,
    proposed: null,
  });

  // COHORT DIVERSITY PASS: art-direct the whole set together so the ads spread
  // across distinct environments / lighting / camera instead of each being
  // designed blind to its siblings (the near-duplicate problem). One LLM call
  // returns a scene per renderable box. Only worth it with 2+ ads to render;
  // as-is boxes (drop-in user images) don't render, so they're excluded. On any
  // failure — or when disabled — cohortDirections stays null and each box falls
  // back to the per-box art director inside generateOneCreative, so the set
  // always builds. A partial re-run diversifies whatever is still open.
  // Only 'generate'/'seed' boxes consume a cohort-planned scene. as_is boxes
  // don't render at all; reference boxes recreate the user's image look via
  // their own replication concept, ignoring the cohort scene. Exclude both.
  let cohortDirections = null;
  const renderableBoxes = openBoxes.filter((b) => {
    const m = resolveBoxMode(b, urlByAssetId).mode;
    return m !== "as_is" && m !== "reference";
  });
  if (isCohortDiversityEnabled() && renderableBoxes.length >= 2) {
    const groundingId =
      resolvedProduct?.product_id ||
      resolvedProduct?.id ||
      getPlanProduct(plan?.plan_data)?.product_id ||
      null;
    const grounding = groundingId
      ? await fetchProductGrounding(supabase, userId, groundingId)
      : null;
    const cohortProductImages = grounding?.image_url
      ? [grounding.image_url]
      : approvedSeedUrls.slice(0, 1);
    cohortDirections = await planCohortVisualDirections({
      creativeCtx,
      boxes: renderableBoxes,
      product: resolvedProduct,
      productImageUrls: cohortProductImages,
    });
    if (cohortDirections) {
      console.log("[buildCohortCreatives] cohort directions planned", {
        plan_id: planId, ads: Object.keys(cohortDirections).length,
      });
    }
  }

  let filled = 0;
  let failures = 0;
  // Which boxes failed + why — returned to the caller so the completion message
  // can name them, and logged durably (event_logs) so a failure is diagnosable
  // after the fact instead of vanishing into console.warn.
  const failedAds = [];

  const worker = async (box) => {
    try {
      const { mode, seedUrls, referenceUrl } = resolveBoxMode(box, urlByAssetId);
      // A box with its own image seeds from THAT; otherwise carry the approved
      // style forward (empty on the first pass → product-image fallback inside
      // generateOneCreative). No box is ever blocked on a pre-approved seed.
      // Reference mode is the exception: the shared image is the STYLE, not the
      // product — pass [] so generateOneCreative resolves the REAL product from
      // the catalog (never a prior generated ad) to place into that style.
      const productImageUrls = mode === "reference" ? [] : (seedUrls || approvedSeedUrls);

      // The stable half of the generation args — reused verbatim on a judge retry.
      const baseArgs = {
        ctx,
        supabase,
        userId,
        plan,
        product: resolvedProduct,
        angle: box.angle,
        adIndex: box.ad_index,
        productImageUrls,
        directedHook: cohortDirections?.[box.ad_index]?.hook || null,
        styleNote: mode === "generate" ? styleNote || null : null,
        useImageAsIs: mode === "as_is",
        // "Make one like this": recreate the user's shared image's look around the
        // real product (buildReplicationInstruction path in generateOneCreative).
        referenceAdUrls: mode === "reference" && referenceUrl ? [referenceUrl] : [],
        creativeCtx,
      };
      // The cohort pass already authored this box's scene for set-wide diversity;
      // hand it over so generateOneCreative skips the per-box art director. Null
      // (cohort disabled / failed / as-is box) → per-box direction, as before.
      const directedScene = cohortDirections?.[box.ad_index]?.scene || null;
      // On-image words the cohort director decided for this ad (may be null). Rides
      // with directedScene so the text pairs with the scene it was written for.
      const directedOverlayText = cohortDirections?.[box.ad_index]?.overlay_text || null;

      // AI PRODUCT-MOTION VIDEO (Slice 4). When this box's angle recommends video
      // and AI motion is enabled, generate the ad image and animate it into a clip,
      // binding it as a video. Only for 'generate' boxes — a user's drop-in clip
      // already binds as video by its asset mime. Honest degrade: video step fails
      // but the image landed → bind the image; nothing → the failure path. The
      // asset's mime drives media_type at the bridge, so binding the asset_id is
      // enough (no media_type set here), same as a drop-in clip.
      if (isAiMotionEnabled() && mode === "generate" && box?.angle?.recommended_format === "video") {
        const res = await generateProductMotionVideo({ baseArgs, planId, userId, supabase });
        const boundAssetId = res.videoAssetId || res.fallbackImageAssetId || null;
        if (boundAssetId) {
          const { creatives: cur, locked_state } = await loadDraft(supabase, userId, planId);
          const idx = (cur || []).findIndex((c) => c?.ad_index === box.ad_index);
          if (idx === -1) return { ok: false };
          cur[idx] = applyBind(cur[idx], {
            angle: box.angle,
            asset_id: boundAssetId,
            copy: copyFromGeneratedAd(res.generatedCopy),
            cta: res.generatedCopy?.cta || null,
          });
          await writeDraft(supabase, userId, planId, cur, locked_state);
          filled++;
          if (!res.videoAssetId) {
            console.warn("[buildCohortCreatives] product-motion degraded to still image", {
              plan_id: planId, ad_index: box.ad_index, reason: res.error,
            });
          }
          await patchPhaseState(supabase, userId, planId, {
            generation_progress: {
              total: (cur || []).length,
              completed: (cur || []).filter((c) => deriveStatus(c) === "complete").length,
              current_angle: box.angle?.label || null,
              started_at: new Date().toISOString(),
            },
          });
          return { ok: true };
        }
        failures++;
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: res.error || "video_generation_failed" });
        await logEvent({
          level: "warn",
          source: "creative-build",
          eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} product-motion video failed to generate`,
          context: { plan_id: planId, ad_index: box.ad_index, mode, reason: res.error || "video_generation_failed" },
          userId,
        });
        return { ok: false };
      }

      // CAROUSEL GENERATION (Slice 6). When this box's angle recommends a
      // carousel and carousel-gen is enabled, generate N distinct card images
      // and bind them as a carousel — only for 'generate' boxes (a drop-in /
      // reference / as-is box keeps its single-asset path). Honest degrade: one
      // card → single image; zero cards → the same failure path as below.
      if (isCarouselGenEnabled() && mode === "generate" && box?.angle?.recommended_format === "carousel") {
        const { cards, shared, cta } = await generateCarouselCards({ baseArgs, planId, userId, supabase });
        if (cards.length >= 2 || cards.length === 1) {
          const { creatives: cur, locked_state } = await loadDraft(supabase, userId, planId);
          const idx = (cur || []).findIndex((c) => c?.ad_index === box.ad_index);
          if (idx === -1) return { ok: false };
          cur[idx] = cards.length >= 2
            ? applyBind(cur[idx], { angle: box.angle, media_type: "carousel", cards, copy: shared, cta: cta || null })
            // Only one card came back — ship it as a single image, not a 1-card carousel.
            : applyBind(cur[idx], { angle: box.angle, asset_id: cards[0].asset_id, copy: shared, cta: cta || null });
          await writeDraft(supabase, userId, planId, cur, locked_state);
          filled++;
          await patchPhaseState(supabase, userId, planId, {
            generation_progress: {
              total: (cur || []).length,
              completed: (cur || []).filter((c) => deriveStatus(c) === "complete").length,
              current_angle: box.angle?.label || null,
              started_at: new Date().toISOString(),
            },
          });
          return { ok: true };
        }
        // Zero cards generated — treat as a generation failure (same as below).
        failures++;
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: "carousel_generation_failed" });
        await logEvent({
          level: "warn",
          source: "creative-build",
          eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} carousel failed to generate`,
          context: { plan_id: planId, ad_index: box.ad_index, mode, reason: "carousel_generation_failed" },
          userId,
        });
        return { ok: false };
      }

      // Produce the ad within a small attempt budget. Attempt 1 uses the
      // cohort-planned scene; a retry re-rolls with fresh art direction. Retries
      // exist ONLY to recover from a transient generation FAILURE (art direction
      // or image error) — there is NO quality judge. Every ad that generates
      // ships on its first shot; the owner refines or regenerates any they don't
      // like. A box is only left open if generation genuinely couldn't produce
      // an image within the budget.
      const MAX_ATTEMPTS = 2;
      let gen = null;
      let lastErr = null;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const candidate = await generateOneCreative({
          ...baseArgs,
          directedScene: attempt === 1 ? directedScene : null,
          directedOverlayText: attempt === 1 ? directedOverlayText : null,
        });

        if (candidate.error || !candidate.imageResult?.ok) {
          const err = candidate.error || candidate.imageResult?.error;
          lastErr = err || "unknown_generation_error";
          // no_product_image is deterministic — retrying can't conjure a product.
          if (candidate.error === "no_product_image") {
            console.warn("[buildCohortCreatives] box gen failed (unretryable)", {
              plan_id: planId, ad_index: box.ad_index, mode, error: err,
            });
            break;
          }
          console.warn("[buildCohortCreatives] box gen failed", {
            plan_id: planId, ad_index: box.ad_index, mode, attempt, error: err,
          });
          continue; // transient (art direction / image) — re-roll if budget left
        }

        // Got a usable ad — ship it. First shot goes through, no quality gate.
        gen = candidate;
        break;
      }

      if (!gen) {
        failures++;
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: lastErr });
        console.warn("[buildCohortCreatives] box left open — generation failed", {
          plan_id: planId, ad_index: box.ad_index, mode, reason: lastErr,
        });
        // Durable so the failure is diagnosable later (console-only vanished before).
        await logEvent({
          level: "warn",
          source: "creative-build",
          eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} failed to generate (${mode})`,
          context: { plan_id: planId, ad_index: box.ad_index, mode, reason: lastErr },
          userId,
        });
        return { ok: false };
      }

      const { imageResult, generatedCopy } = gen;

      // An as-is image is already the user's saved asset — reuse the provided
      // asset_id directly instead of re-saving. A generated image is a fresh Fal
      // URL that must be persisted to assets before it can be bound.
      let assetId = null;
      if (mode === "as_is" && box?.provided_image?.asset_id) {
        assetId = box.provided_image.asset_id;
      } else {
        const saved = await saveImageToAssets({
          imageUrl: imageResult.url,
          fileName: `creative-${planId.slice(0, 8)}-ad${box.ad_index}`,
          userId,
          supabase,
          category: "lifestyle",
          sourceUrl: imageResult.url,
        });
        if (!saved.success || !saved.data?.id) {
          failures++;
          failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: `asset_save_failed: ${saved.error || "unknown"}` });
          console.warn("[buildCohortCreatives] asset save failed", {
            plan_id: planId, ad_index: box.ad_index, error: saved.error,
          });
          return { ok: false };
        }
        assetId = saved.data.id;
      }

      // Re-load + bind by ad_index so a concurrent write to another box (or a
      // user edit) isn't clobbered by a stale snapshot.
      const { creatives: cur, locked_state } = await loadDraft(supabase, userId, planId);
      const idx = (cur || []).findIndex((c) => c?.ad_index === box.ad_index);
      if (idx === -1) return { ok: false };
      cur[idx] = applyBind(cur[idx], {
        angle: box.angle,
        asset_id: assetId,
        copy: copyFromGeneratedAd(generatedCopy),
        cta: generatedCopy?.cta || null,
      });
      await writeDraft(supabase, userId, planId, cur, locked_state);
      filled++;

      // Row-level progress after each landing so the editor fills in live.
      await patchPhaseState(supabase, userId, planId, {
        generation_progress: {
          total: (cur || []).length,
          completed: (cur || []).filter((c) => deriveStatus(c) === "complete").length,
          current_angle: box.angle?.label || null,
          started_at: new Date().toISOString(),
        },
      });
      return { ok: true };
    } catch (boxErr) {
      failures++;
      failedAds.push({ ad_index: box?.ad_index, angle: box?.angle?.label || null, reason: `threw: ${boxErr?.message || "unknown"}` });
      console.warn("[buildCohortCreatives] box threw", {
        plan_id: planId, ad_index: box?.ad_index, error: boxErr?.message,
      });
      return { ok: false };
    }
  };

  await runPool(openBoxes, worker, concurrency);

  console.log("[buildCohortCreatives] done", {
    plan_id: planId, filled, requested: openBoxes.length, failures,
  });
  return { filled, requested: openBoxes.length, failures, failedAds };
}
