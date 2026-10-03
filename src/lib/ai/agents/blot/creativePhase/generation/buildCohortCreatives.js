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

import { isV2 } from "@/lib/ads/creative/v2/flag";
import { deriveStatus, applyBind, missingForComplete } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { carriesLine } from "@/lib/ads/creative/ownerPictureWords";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { refreshStaleBrandPages } from "@/lib/brand/refreshStalePages";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateOneCreative } from "./generateOneCreative";
import { generateCarouselCards } from "./generateCarouselCards";
import { isV2Carousel, needsCards, writeBoxCards, drawV2CarouselBox, carouselInputs } from "./buildV2Carousel";
import { CAROUSEL_ADS_ENABLED } from "@/lib/ads/creative/videoAdsEnabled";
import { MIN_CAROUSEL_CARDS } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { generateProductMotionVideo } from "./generateProductMotionVideo";
import { planCohortBriefs } from "./planCohortBriefs";
import { copyForBox } from "./buildCreativeContext";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";
import { getPlanProduct, getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";
import { resolveBuildableFormat } from "@/lib/ads/creative/videoAdsEnabled";
import { loadDraft, updateDraft, patchPhaseState, readPhaseStateOnly } from "../tools/sharedHelpers";
import { getPhaseState } from "../phaseState";
import { logEvent } from "@/lib/utils/eventLog";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { meterFor } from "@/lib/billing/credits";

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
/**
 * The words on this ad's picture.
 *
 * ⚠️ THE APPROVED SHOT OUTRANKS THE COHORT BRIEF. Two passes write on-image words:
 * propose_ad_scenes, which the OWNER read and approved, and the cohort brief, a
 * later machine pass nobody has seen. Only the brief reached the render, so on a
 * replication — where the instruction is built separately and falls back to the
 * Meta copy headline — the approved wording was never consulted at all.
 *
 * Live 2026-08-19: the owner gave three exact headlines and approved them, and all
 * three ads rendered different lines. A human-approved record outranks a machine
 * pass that ran after it.
 *
 * ## ⚠️ AND THE APPROVED SHOT CAN ITSELF GO STALE
 *
 * Live 2026-08-19, same account, later run. The owner typed: *I want the headline to
 * be "Your Meta ads that run themselves", then run themselves should be in brand
 * color.* Blot replied "Ad 1 is updated with that headline" and called no tool. The
 * ad rendered "Your Meta ads. On autopilot." — the line from before they asked.
 *
 * The copy got the change and the picture did not, because the two are decided at
 * different moments. resolvePictureWords already knows the rule (a line the owner
 * agreed to outranks one written after they agreed) but it only runs when a shot is
 * DRAFTED. The hook was updated later, at build, so nothing re-ran it. And
 * redrawsThatNeverHappened cannot catch this either: it checks a redraw CLAIMED
 * inside a tool call, and the claim here was made in prose with no tool call at all.
 *
 * So the same rule is applied once more at the last moment the two meet. Normal
 * flow: a no-op, because the shot was already reconciled when it was drafted.
 *
 * Two things it will not do. It never overrides words the OWNER typed — those
 * outrank a hook, whenever they were written. And it never puts words on a picture
 * that had none, because a bare frame is a real, chosen outcome and printing a
 * headline onto one would be the opposite of the bug being fixed.
 */
export function pictureWordsForBox(box, cohortBriefs) {
  const scene = box?.approved_scene;
  const words = scene?.on_image_text || cohortBriefs?.[box?.ad_index]?.overlay_text || null;
  if (!words) return null;

  const hook = typeof box?.angle?.hook === "string" ? box.angle.hook.trim() : "";
  if (!hook || scene?.words_are_the_owners) return words;
  return carriesLine(words, hook) ? words : hook;
}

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
 * Has the owner hit Stop since this build started?
 *
 * The build is detached from any request, so nothing can interrupt it from the
 * outside — the cancel route writes a flag and we poll it here, between boxes,
 * where the next thing to happen is an expensive image generation. One extra
 * SELECT per box against 60-120s of Fal time is not worth optimizing.
 *
 * Fails OPEN on a read error: a flaky select should not silently abandon a build
 * the user is waiting on. Worst case they press Stop again.
 */
async function stopRequested(supabase, userId, planId) {
  try {
    const { phase } = await readPhaseStateOnly(supabase, userId, planId);
    return phase.canceled_at ? { ok: false, reason: "canceled" } : { ok: true };
  } catch {
    return { ok: true };
  }
}

/**
 * Resolve how a single box should be built from the user's shared image (if any).
 * Intent comes from `provided_image.use` (the one-shot build_campaign path) and
 * falls back to `ad_ready` (the multi-turn vision-classified path):
 *   - drop_in / ad_ready → 'as_is'     (skip Fal, use the image exactly, write copy)
 *   - replicate          → 'reference' + EXACT (keep the ad's layout, swap the product)
 *   - like_this          → 'reference' (recreate the image's look around the product)
 *   - seed / plain       → 'seed'      (generate a new scene from that image)
 *   - nothing earmarked  → 'generate'  (product image / approved-style seed)
 * Pure — no IO. The box's url comes from one of two places: a library asset
 * resolved through `urlByAssetId`, or `provided_image.url` set directly — which
 * is how a REFERENCE AD from the Research panel travels, since it has no
 * `assets` row and therefore no id to resolve.
 * For 'reference', the image is the STYLE source (referenceUrl), not the product —
 * the real product is resolved downstream, so seedUrls stays null.
 *
 * `replicateExactly` picks the fidelity downstream in buildReplicationInstruction
 * (the same choke point the chat replicate_ad tool uses): exact keeps the
 * reference's layout, crop, lighting and text placement and swaps in only the
 * product and the words; inspired restages the scene in that style. Which one is
 * the USER'S decision, captured in chat and carried here as the `use`.
 */
export function resolveBoxMode(box, urlByAssetId = {}) {
  const provided = box?.provided_image || null;
  const providedUrl = provided
    ? provided.url || (provided.asset_id ? urlByAssetId[provided.asset_id] || null : null)
    : null;
  if (provided && providedUrl) {
    const use = provided.use || (provided.ad_ready === true ? "drop_in" : "seed");
    if (use === "drop_in") {
      return { mode: "as_is", seedUrls: [providedUrl], referenceUrl: null, replicateExactly: false };
    }
    if (use === "replicate") {
      return { mode: "reference", seedUrls: null, referenceUrl: providedUrl, replicateExactly: true };
    }
    if (use === "like_this") {
      return { mode: "reference", seedUrls: null, referenceUrl: providedUrl, replicateExactly: false };
    }
    return { mode: "seed", seedUrls: [providedUrl], referenceUrl: null, replicateExactly: false };
  }
  // ⚠️ EARMARKED BUT UNRESOLVABLE IS NOT THE SAME AS "NOTHING EARMARKED".
  // Both used to return a bare `generate`, so a box carrying the user's explicit
  // "run THIS image" quietly became an invented picture — indistinguishable, to
  // every caller, from an ad that was always meant to be generated. The flag lets
  // the builder fail the box loudly instead of spending a generation on the wrong
  // ad. Kept off the resolved paths so nothing else has to read it.
  if (provided) {
    return {
      mode: "generate", seedUrls: null, referenceUrl: null, replicateExactly: false,
      unresolvedProvidedImage: true,
    };
  }
  return { mode: "generate", seedUrls: null, referenceUrl: null, replicateExactly: false };
}

/**
 * Fill every open box in the plan's cohort. Returns { filled, requested,
 * failures, failedAds, outOfCredits }. Caller owns status transitions + the
 * completion message. `outOfCredits` is a structured fact from the billing
 * layer — every box already built is kept and every failed reservation is
 * refunded, so the caller's job is only to say so plainly.
 *
 * @param {Object} args
 * @param {Object} args.ctx        - runtime ctx (imageModel, meters, etc.)
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.planId
 * @param {Object} args.plan       - campaign_plans row ({ plan_data, ... })
 * @param {Object} [args.product]  - product override; defaults to the plan's own
 * @param {string} [args.styleNote]
 * @param {number} [args.concurrency]
 */

/**
 * The opening line this ad is bound to, if any.
 *
 * ⚠️ SAME PRECEDENCE buildAdPrompt USES FOR ITS LEAD HOOK, and it has to stay
 * that way. The prompt tells the writer to open on this exact line; the variant
 * gate then requires every alternate body to keep it. Read the hook from a
 * different place here and the two disagree — the writer is told to deliver a
 * line the gate is not checking for, and the alternates quietly drop the words
 * the owner approved on three impressions out of four.
 */
function agreedHookFor(box, cohortBriefs) {
  const brief = cohortBriefs?.[box?.ad_index]?.hook;
  if (typeof brief === "string" && brief.trim()) return brief.trim();
  const angle = box?.angle?.hook;
  return typeof angle === "string" && angle.trim() ? angle.trim() : null;
}

/**
 * The button this box ships with: the one agreed with its copy, else the generated one.
 * A v2 concept picks its own (designSchema draft.cta), so a software trial is not handed the
 * objective's "Shop now" (harness build 2026-09-30).
 */
export const ctaFor = (box, generated) => box?.agreed_copy?.cta || generated || null;

export async function buildCohortCreatives(args) {
  // Establish the usage meter for the WHOLE build, not just the per-creative
  // work. generateOneCreative opens its own scope, but the cohort-level LLM calls
  // (visual-direction planning) and the video generation happen OUT here — and
  // this function is reachable from `/api/plans/[id]/build-ad-set-creatives`,
  // which is not inside any chat-turn scope. Without this, those calls ran free.
  const userId = args?.userId ?? args?.ctx?.userId;
  const supabase = args?.supabase ?? args?.ctx?.supabase;
  return runWithUsageMeter(
    userId && supabase ? { userId, supabase, action: "creative" } : null,
    () => buildCohortCreativesImpl(args),
  );
}

async function buildCohortCreativesImpl({
  ctx,
  supabase,
  userId,
  planId,
  plan,
  product = null,
  styleNote = null,
  onlyAdIndexes = null,
  concurrency = DEFAULT_CONCURRENCY,
  // Called between ads, before the expensive part. Returns { ok: false, reason }
  // to abandon everything not yet started. runGeneration passes the lease
  // heartbeat here, so one round trip both proves this run is still alive and
  // observes the Stop flag. Defaults to a Stop-only check for the callers that
  // run inside their own request and hold no lease.
  shouldContinue = null,
  // Called after an ad is generated, before it is written. False means this run
  // no longer owns the build and must discard the result rather than overwrite
  // whatever the current owner has written. Defaults to always-yes.
  canBind = null,
}) {
  const resolvedProduct = product || getPlanProductForCreative(plan?.plan_data);

  const { creatives, locked_state: startState } = await loadDraft(supabase, userId, planId);
  // When the whole build began, stamped by whatever flipped it to generating. Carried through
  // every progress write so the owner's timer counts from the start, not from the last landing.
  // A resumed run (the cron, a takeover) keeps the original start, since the owner has been
  // waiting since then.
  const buildStartedAt = getPhaseState(startState).generation_progress?.started_at || new Date().toISOString();
  // `onlyAdIndexes`: a build for some ads, not the whole cohort (an idea picked for one added ad).
  const openBoxes = (creatives || []).filter((c) => deriveStatus(c) !== "complete" && (!Array.isArray(onlyAdIndexes) || onlyAdIndexes.includes(c?.ad_index)));
  if (openBoxes.length === 0) {
    return { filled: 0, requested: 0, failures: 0, nothing_to_do: true };
  }

  // Resolve each open box's own earmarked provided image (drop-in / seed / like-this).
  //
  // NOT resolved any more: the already-complete boxes' images. Those were fed in
  // as `productImageUrls`, which generateOneCreative treats as the IDENTITY-LOCKED
  // product reference ("keep the product exactly as shown") — so every ad built
  // after the first was a re-render of a previous ad, and with 2+ complete boxes
  // buildAdInstruction switched to its multi-product phrasing and asked for a
  // collage of them. That is why adding an ad set produced ads that looked like
  // what was already in the library. The product photo is the only correct
  // identity reference; a blessed LOOK travels as `styleNote` (text), not as a
  // reference image.
  const providedAssetIds = [
    ...new Set(openBoxes.map((b) => b?.provided_image?.asset_id).filter(Boolean)),
  ];
  const urlByAssetId = await resolveAssetUrls(supabase, userId, providedAssetIds);

  // ⚠️ REFRESH BEFORE READ, and it has to be in that order. The voice anchors the
  // copywriter quotes as "the advertiser's own words" come from
  // branding.scraped_pages, which was written once at import and never again. A
  // campaign built months later sold the offer the site used to have: three ads
  // went out saying "1,000 credits" after the real grant became 3,000, with the
  // correct number stated twice elsewhere in the same session (2026-08-15).
  //
  // This is the ONE place it belongs. buildBrandKit itself would be wrong — the
  // chat route calls it every turn — and a single-ad regenerate does not need it
  // either. A whole-campaign build is exactly the moment worth re-reading the
  // site: it is infrequent, it is already slow, and it is the point where being
  // wrong gets printed onto an image.
  //
  // Best-effort by contract: it never throws and never blanks a cached page, so a
  // site that is down or slow costs this build nothing but the copy it already had.
  await refreshStaleBrandPages({ supabase, userId });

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

  // COHORT BRIEF PASS: one LLM call that writes each ad's HOOK (and whether a
  // short line belongs on its image) with the whole set in view, so two ads on
  // the same angle never open with the same line.
  //
  // It no longer writes SCENES. Visual diversity is now structural — each ad is
  // assigned a different staging technique by ad_index (see angleDirection.js) —
  // rather than something one model is asked to spread across a set it can see
  // all at once. That asking-nicely approach anchored: shown four angles for one
  // product, it wrote four variations of one idea, and the written-out scenes
  // over-specified the image model into the same flat shot every time.
  //
  // Only worth it with 2+ ads; as-is boxes don't render, and reference boxes
  // recreate a user image's look, so both are excluded. On failure the map stays
  // null and every ad still builds from its own angle.
  const gate = shouldContinue || (() => stopRequested(supabase, userId, planId));

  // Checked before the brief pass so a Stop (or a lost lease) in the first
  // seconds skips that LLM call too, not just the images.
  const preflight = await gate();
  if (!preflight.ok) {
    return {
      filled: 0, requested: openBoxes.length, failures: 0, failedAds: [],
      canceled: preflight.reason === "canceled", abortReason: preflight.reason,
    };
  }

  let cohortBriefs = null;
  const renderableBoxes = openBoxes.filter((b) => {
    // A box whose earmarked image is missing is about to be failed, not built, so
    // it must not take a hook from the cohort brief — the pass writes each ad's
    // opening line "with the whole set in view", and an ad that never renders
    // would push the ads that DO render off the lines they should have had.
    const { mode, unresolvedProvidedImage } = resolveBoxMode(b, urlByAssetId);
    if (unresolvedProvidedImage) return false;
    return mode !== "as_is" && mode !== "reference";
  });
  // Creative v2 boxes arrive with their words and picture already written (creative/v2), so
  // the pass that would write them again is skipped for those; it still runs for the rest.
  const briefedBoxes = renderableBoxes.filter((b) => !isV2(b.angle));
  if (briefedBoxes.length >= 2) {
    const groundingId =
      resolvedProduct?.product_id ||
      resolvedProduct?.id ||
      getPlanProduct(plan?.plan_data)?.product_id ||
      null;
    const grounding = groundingId
      ? await fetchProductGrounding(supabase, userId, groundingId)
      : null;
    cohortBriefs = await planCohortBriefs({
      creativeCtx,
      boxes: briefedBoxes,
      product: resolvedProduct,
      productImageUrls: grounding?.image_url ? [grounding.image_url] : [],
    });
  }

  let filled = 0;
  let failures = 0;
  // Set the moment a generation is refused for credits. Every remaining box would
  // be refused the same way, so the pool stops attempting instead of failing N
  // more times — and the caller can say "I stopped because credits ran out"
  // rather than the useless "some ads hit a snag".
  let outOfCredits = false;
  // Set once any box sees the owner's Stop. Latched so the remaining boxes bail
  // on a field read instead of each paying for its own confirming SELECT.
  let canceled = false;
  // Why the run stopped early, if it did: "canceled" (owner pressed Stop) or
  // "lost_lease" (this run was preempted as dead). The caller needs them apart —
  // one is a finished decision, the other means someone else is finishing.
  let abortReason = null;
  // Credit state captured at refusal, handed to the billing modal as-is.
  let creditState = null;
  // Which boxes failed + why — returned to the caller so the completion message
  // can name them, and logged durably (event_logs) so a failure is diagnosable
  // after the fact instead of vanishing into an ephemeral server log.
  const failedAds = [];

  // What the ads in this set have already been shot as, filled in as each one
  // lands. Passed to every later brief so it can steer away — and best-effort on
  // purpose: the pool starts several boxes at once, so the first few see an empty
  // list. The deterministic register rotation in generateOneCreative is what
  // guarantees a spread regardless; this sharpens it when the timing allows.
  const shotSoFar = [];

  /**
   * Bind one finished ad into the draft, atomically with respect to the OTHER
   * boxes building alongside it.
   *
   * This used to be load → findIndex → applyBind → write inline, which is a
   * read-modify-write on the whole creatives array. Two boxes that finished
   * within ~100ms of each other both read the same all-empty snapshot and both
   * wrote it back, so the second one erased the first one's bind. Nothing threw:
   * the image was generated, charged, and saved to `assets`, `filled` counted it,
   * and the owner was told every ad was built — while one box sat empty in the
   * editor with an orphaned asset behind it.
   *
   * Returns the written creatives array, or null if the box is no longer there.
   */
  const bindBox = async (box, patch) => {
    // Last check before the write. An instance that was frozen mid-render and
    // thawed after another run took over would otherwise overwrite the live
    // owner's work with a stale result. Losing the image costs one generation;
    // writing it costs correctness.
    if (canBind && !(await canBind())) {
      canceled = true;
      abortReason = "lost_lease";
      return null;
    }
    return updateDraft(supabase, userId, planId, (cur) => {
      const idx = (cur || []).findIndex((c) => c?.ad_index === box.ad_index);
      if (idx === -1) return null;
      cur[idx] = applyBind(cur[idx], patch);
      return { creatives: cur };
    });
  };

  /** Row-level progress after each landing so the editor fills in live. */
  const reportProgress = (creatives, box) =>
    patchPhaseState(supabase, userId, planId, {
      generation_progress: {
        total: (creatives || []).length,
        completed: (creatives || []).filter((c) => deriveStatus(c) === "complete").length,
        current_angle: box.angle?.label || null,
        started_at: buildStartedAt,
      },
    });

  /**
   * A bound box counts as built only when it is complete, by the same rule the generation loop
   * reads (runGeneration counts boxes still not "complete" as work left).
   *
   * ⚠️ "SAVED" IS NOT "BUILT". This used to count every bind as filled. Harness build
   * 2026-09-30: creative v2 bound its boxes with no CTA, so each box was saved, counted as
   * progress, still open, and drawn again on the next pass, 12 times over, while the barren-pass
   * stop (MAX_BARREN_ATTEMPTS) never fired because every pass "filled" two. An incomplete bind is
   * a failure that names what is missing, so the stop works and the gap is visible the first time.
   */
  const landed = async (bound, box, mode) => {
    const saved = (bound || []).find((c) => c?.ad_index === box.ad_index);
    const missing = missingForComplete(saved);
    await reportProgress(bound, box);
    if (!missing.length) {
      filled++;
      return { ok: true };
    }
    const reason = `incomplete_after_bind: missing ${missing.join(", ")}`;
    failures++;
    failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason });
    await logEvent({
      level: "error",
      source: "creative-build",
      eventType: "cohort.box_generation_failed",
      message: `Ad ${box.ad_index} was saved without ${missing.join(", ")}, so it cannot be complete`,
      context: { plan_id: planId, ad_index: box.ad_index, mode, reason },
      userId,
    }).catch(() => {});
    return { ok: false };
  };

  const worker = async (box) => {
    // Credits ran out on an earlier box — stop, don't add another failure.
    if (outOfCredits) return { ok: false };
    // Stopped by the owner, or preempted. Neither is a failure — this box is
    // deliberately not built, so it must not land in failedAds or the completion
    // message reads like a bug.
    if (canceled) return { ok: false, canceled: true };
    const cont = await gate();
    if (!cont.ok) {
      canceled = true;
      abortReason = cont.reason;
      return { ok: false, canceled: true };
    }
    try {
      const { mode, seedUrls, referenceUrl, replicateExactly, unresolvedProvidedImage } =
        resolveBoxMode(box, urlByAssetId);
      // The user pointed at an image for THIS ad and it could not be loaded.
      // Generating anyway spends a credit to hand back an ad they did not ask
      // for and did not approve, and the swap is invisible in the result — the
      // picture looks finished. Failing the box puts it in failedAds, which the
      // caller already reports by ad, so they can re-share the image.
      if (unresolvedProvidedImage) {
        failures++;
        const reason = "provided_image_unresolved";
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason });
        await logEvent({
          level: "warn",
          source: "creative-build",
          eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} was earmarked an image that no longer resolves`,
          context: {
            plan_id: planId,
            ad_index: box.ad_index,
            reason,
            asset_id: box?.provided_image?.asset_id || null,
            use: box?.provided_image?.use || null,
          },
          userId,
        }).catch(() => {});
        return { ok: false };
      }
      // A box with its own image seeds from THAT; otherwise pass nothing and let
      // generateOneCreative fall back to the catalog product photo. Reference
      // mode passes [] too: the shared image is the STYLE, not the product, so
      // the real product is resolved downstream. Either way the identity
      // reference is always a real product photo, never a prior generated ad.
      const productImageUrls = mode === "reference" ? [] : (seedUrls || []);

      // The stable half of the generation args — reused verbatim on a judge retry.
      const baseArgs = {
        ctx,
        supabase,
        userId,
        plan,
        product: resolvedProduct,
        angle: box.angle,
        adIndex: box.ad_index,
        // The copy agreed with this ad (v2): the layout may set a line of it as supporting type.
        agreedCopy: box.agreed_copy || null,
        productImageUrls,
        directedHook: cohortBriefs?.[box.ad_index]?.hook || null,
        styleNote: mode === "generate" ? styleNote || null : null,
        useImageAsIs: mode === "as_is",
        // "Make one like this": recreate the user's shared image's look around the
        // real product (buildReplicationInstruction path in generateOneCreative).
        referenceAdUrls: mode === "reference" && referenceUrl ? [referenceUrl] : [],
        // "Copy this ad": keep the reference's exact layout and swap in the
        // product + the user's words, instead of restaging the scene. Same
        // engine and the same fidelity flag the chat replicate_ad tool uses —
        // without this the build could only ever produce "in that style", so a
        // user who asked for a copy got a different ad.
        replicateExactly: mode === "reference" && replicateExactly,
        // The picture the OWNER approved for this ad (issue #8). Transferred onto the
        // box by applyApprovedScenes when build_campaign seeded the cohort. Present
        // ⇒ generateOneCreative renders this text and never art-directs its own.
        approvedScene: box?.approved_scene || null,
        // ⚠️ AND THE SHORTER VERSION OF THE SAME THING: a line the owner said this ad's
        // picture should show, agreed on the ads step. generateOneCreative treats it as
        // userScene, so it leads the direction and the art director works within it.
        // Without this the request is read, agreed, and then silently dropped.
        scenePrompt: box?.angle?.picture_direction || null,
        creativeCtx,
      };
      const directedOverlayText = pictureWordsForBox(box, cohortBriefs);
      // Up to 2 short benefit labels from the same pass. Only the layouts with
      // room for them draw them (see adLayouts.js), so an empty list changes
      // nothing about which chrome this ad gets.
      const directedCallouts = cohortBriefs?.[box.ad_index]?.callouts || [];
      // The button label, same pass, same ride-along rule as the callouts.
      const directedReassurance = cohortBriefs?.[box.ad_index]?.reassurance || null;
      // The alternative this product displaces, named by the same pass. Lets the
      // side-by-side layout stage a real object instead of leaving the image
      // model to invent the other half of the frame.
      const directedReplaces = cohortBriefs?.[box.ad_index]?.replaces || null;

      // AI PRODUCT-MOTION VIDEO. When this box's angle recommends video, generate
      // the ad image and animate it into a clip, binding it as a video. Only for
      // 'generate' boxes — a user's drop-in clip already binds as video by its
      // asset mime. Honest degrade: video step fails but the image landed → bind
      // the image; nothing → the failure path. The asset's mime drives media_type
      // at the bridge, so binding the asset_id is enough (no media_type set here),
      // same as a drop-in clip.
      // ⚠️ THE LAST GATE, and the one that actually protects spend. The two enums
      // above stop a NEW plan asking for a clip; this stops an OLD one. A plan
      // drafted before the switch still carries recommended_format "video" in the
      // DB, and rebuilding it would render a clip nobody can support and bill
      // ~$1.50-$2.00 for it. resolveBuildableFormat degrades those to image.
      if (mode === "generate" && resolveBuildableFormat(box?.angle?.recommended_format) === "video") {
        // The meter is REQUIRED here, not optional: a reel is the single most
        // expensive thing Blot generates (~$1.50-$2.00 a clip), and runFalOp only
        // reserves credits when it is given one. Omitting it does not fail — it
        // silently generates the video for free.
        const res = await generateProductMotionVideo({
          baseArgs, planId, userId, supabase,
          meter: meterFor({ userId, supabase }, "video"),
        });
        const boundAssetId = res.videoAssetId || res.fallbackImageAssetId || null;
        if (boundAssetId) {
          const bound = await bindBox(box, {
            angle: box.angle,
            asset_id: boundAssetId,
            copy: copyForBox(res.generatedCopy, box, { agreedHook: agreedHookFor(box, cohortBriefs) }),
            cta: ctaFor(box, res.generatedCopy?.cta),
          });
          if (!bound) return { ok: false };
          return landed(bound, box, mode);
        }
        failures++;
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: res.error || "video_generation_failed" });
        await logEvent({
          level: "warn",
          source: "creative-build",
          eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} product-motion video failed to generate`,
          context: {
            plan_id: planId,
            ad_index: box.ad_index,
            mode,
            reason: res.error || "video_generation_failed",
            instruction: res.instruction || null,
          },
          userId,
        });
        return { ok: false };
      }

      // ⚠️ A WRITTEN V2 CAROUSEL IS DRAWN ON THE V2 ROAD (migration item 4, 2026-10-03): card 1 sets
      // the look, the rest follow it, each card saved as it lands so a run that ends mid-carousel
      // resumes (buildV2Carousel.js). Behind the switch; with it off the box builds as one image.
      if (CAROUSEL_ADS_ENABLED && mode === "generate" && (isV2Carousel(box) || needsCards(box))) {
        const productId = resolvedProduct?.product_id || resolvedProduct?.id || null;
        // A carousel the campaign's writer marked gets its cards written first, from the picked ad.
        const carouselBox = needsCards(box)
          ? await writeBoxCards(ctx, { supabase, userId, planId, box, creatives, product: { productId, productUrls: [], title: resolvedProduct?.title || null } }).catch(() => null)
          : box;
        const inputs = carouselBox && await carouselInputs({ supabase, userId, creativeCtx, productId });
        const { cards } = carouselBox ? await drawV2CarouselBox({ supabase, userId, planId, box: carouselBox, ...inputs, ctx, meter: meterFor(ctx, "image"), gate }) : { cards: [] };
        if (cards.length >= MIN_CAROUSEL_CARDS) {
          const bound = await bindBox(carouselBox, { angle: carouselBox.angle, media_type: "carousel", cards, copy: copyForBox(null, carouselBox, {}), cta: ctaFor(carouselBox, null) });
          if (!bound) return abortReason === "lost_lease" ? { ok: false, canceled: true } : { ok: false };
          return landed(bound, box, mode);
        }
        failures++;
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: "carousel_generation_failed" });
        await logEvent({
          level: "warn", source: "creative-build", eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} carousel drew ${cards.length} of ${carouselBox?.angle?.cards?.length || 0} cards`,
          context: { plan_id: planId, ad_index: box.ad_index, mode, reason: "carousel_generation_failed" }, userId,
        }).catch(() => {});
        return { ok: false };
      }

      // CAROUSEL GENERATION. When this box's angle recommends a carousel,
      // generate N distinct card images and bind them as a carousel — only for
      // 'generate' boxes (a drop-in / reference / as-is box keeps its
      // single-asset path). Honest degrade: one card → single image; zero cards
      // → the same failure path as below.
      if (mode === "generate" && box?.angle?.recommended_format === "carousel") {
        const { cards, shared, cta } = await generateCarouselCards({ baseArgs, planId, userId, supabase });
        if (cards.length >= 1) {
          const bound = await bindBox(
            box,
            cards.length >= 2
              ? { angle: box.angle, media_type: "carousel", cards, copy: shared, cta: ctaFor(box, cta) }
              // Only one card came back — ship it as a single image, not a 1-card carousel.
              : { angle: box.angle, asset_id: cards[0].asset_id, copy: shared, cta: ctaFor(box, cta) },
          );
          if (!bound) return { ok: false };
          return landed(bound, box, mode);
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

      // Produce the ad within a small attempt budget. Retries exist ONLY to
      // recover from a transient generation FAILURE — there is NO quality judge.
      // Every ad that generates ships on its first shot; the owner refines or
      // regenerates any they don't like. A box is only left open if generation
      // genuinely couldn't produce an image within the budget. The direction is
      // deterministic now, so a retry is a genuine re-roll of the same brief.
      const MAX_ATTEMPTS = 2;
      let gen = null;
      let lastErr = null;
      // The instruction from the last attempt, kept so a FAILED box is still
      // diagnosable. A successful ad records its prompt on the saved asset, but
      // a failure produces no asset — without this the ads you most want to
      // inspect are the only ones with no prompt anywhere.
      let lastInstruction = null;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const candidate = await generateOneCreative({
          ...baseArgs,
          directedOverlayText,
          directedCallouts,
          directedReassurance,
          directedReplaces,
          // Snapshot, not the live array — a later push mid-call would change
          // the brief under the model.
          siblingDirections: [...shotSoFar],
          // Every box's slot is known up front, so each ad can be told what the
          // others are taking instead of waiting for them to finish.
          // Every box in the set, not just the ones being built now: an ad that
          // is already finished still occupies its staging on the page.
          peerAdIndexes: (creatives || []).map((b) => b.ad_index).filter((i) => i !== box.ad_index),
        });
        if (candidate.instruction) lastInstruction = candidate.instruction;
        if (candidate.directionSummary) shotSoFar.push(candidate.directionSummary);

        if (candidate.error || !candidate.imageResult?.ok) {
          const err = candidate.error || candidate.imageResult?.error;
          lastErr = err || "unknown_generation_error";
          // A refused reservation is a STRUCTURED fact from the billing layer, not
          // a string to pattern-match. Carry it up so the completion message can
          // name the real reason instead of guessing from the error text.
          if (candidate.imageResult?.outOfCredits) {
            outOfCredits = true;
            creditState = candidate.imageResult.creditState || null;
            lastErr = "out_of_credits";
            break;
          }
          // Deterministic failures — retrying can't conjure a product or an angle.
          if (candidate.error === "no_product_image" || candidate.error === "no_direction") {
            break;
          }
          continue; // transient image error — re-roll if budget left
        }

        // Got a usable ad — ship it. First shot goes through, no quality gate.
        gen = candidate;
        break;
      }

      if (!gen) {
        failures++;
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: lastErr });
        // Durable so the failure is diagnosable later (console-only vanished
        // before). The instruction rides along: "it failed" is a symptom, the
        // prompt is the evidence. Null only when the failure landed BEFORE an
        // instruction existed (no product image / no angle to work from).
        await logEvent({
          level: "warn",
          source: "creative-build",
          eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} failed to generate (${mode})`,
          context: {
            plan_id: planId,
            ad_index: box.ad_index,
            mode,
            reason: lastErr,
            instruction: lastInstruction,
          },
          userId,
        });
        return { ok: false };
      }

      const { imageResult, generatedCopy, instruction } = gen;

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
          // The exact text the image model got — read back on every preview of
          // this ad, so an owner is never looking at an image they can't explain.
          generationPrompt: instruction || null,
        });
        if (!saved.success || !saved.data?.id) {
          failures++;
          const reason = `asset_save_failed: ${saved.error || "unknown"}`;
          failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason });
          // Logged like every other failure. This branch and the catch below were
          // the only two that failed a box without leaving a durable trace, which
          // is exactly the pair you end up staring at when a box comes back empty.
          await logEvent({
            level: "warn",
            source: "creative-build",
            eventType: "cohort.box_generation_failed",
            message: `Ad ${box.ad_index} generated but its image couldn't be saved`,
            context: { plan_id: planId, ad_index: box.ad_index, mode, reason, instruction: instruction || null },
            userId,
          });
          return { ok: false };
        }
        assetId = saved.data.id;
      }

      const bound = await bindBox(box, {
        angle: box.angle,
        asset_id: assetId,
        copy: copyForBox(generatedCopy, box, { agreedHook: agreedHookFor(box, cohortBriefs) }),
        cta: ctaFor(box, generatedCopy?.cta),
        // What this picture SAYS, kept with the ad. A redraw can then offer to
        // keep the ad's words instead of silently returning a wordless photo.
        overlay: { text: directedOverlayText, callouts: directedCallouts, reassurance: directedReassurance },
      });
      if (!bound) {
        // Preempted rather than broken: another run owns this build now and will
        // rebuild this box. Counting it as a failure would report a takeover as
        // a generation error to the user.
        if (abortReason === "lost_lease") return { ok: false, canceled: true };
        // The box vanished from the draft between seeding and binding. The image
        // exists in `assets` and is now orphaned — say so, rather than returning
        // a bare failure the caller counts but can't explain.
        failures++;
        failedAds.push({ ad_index: box.ad_index, angle: box.angle?.label || null, reason: "box_missing_at_bind" });
        await logEvent({
          level: "warn",
          source: "creative-build",
          eventType: "cohort.box_generation_failed",
          message: `Ad ${box.ad_index} generated but its box was gone at bind time`,
          context: { plan_id: planId, ad_index: box.ad_index, mode, reason: "box_missing_at_bind", asset_id: assetId },
          userId,
        });
        return { ok: false };
      }
      return landed(bound, box, mode);
    } catch (boxErr) {
      failures++;
      const reason = `threw: ${boxErr?.message || "unknown"}`;
      failedAds.push({ ad_index: box?.ad_index, angle: box?.angle?.label || null, reason });
      await logEvent({
        level: "error",
        source: "creative-build",
        eventType: "cohort.box_generation_failed",
        message: `Ad ${box?.ad_index} threw during generation`,
        context: { plan_id: planId, ad_index: box?.ad_index, reason, stack: boxErr?.stack?.slice(0, 1200) || null },
        userId,
      }).catch(() => {});
      return { ok: false };
    }
  };

  await runPool(openBoxes, worker, concurrency);

  // TRUST THE DRAFT, NOT THE COUNTER. `filled` counts binds this run ISSUED; it
  // is not evidence they survived. That gap is what made the lost-update bug
  // invisible for so long — the run reported 4 of 4 built while one box sat empty
  // with an orphaned asset behind it. Re-reading the draft once at the end costs
  // nothing and makes the returned numbers describe what is actually persisted.
  const { creatives: final } = await loadDraft(supabase, userId, planId);
  // Skipped-by-Stop boxes are empty ON PURPOSE. Running the lost-bind audit over
  // them would log a storage error per box and report the cancel as N failures.
  for (const b of canceled ? [] : openBoxes) {
    const box = (final || []).find((c) => c?.ad_index === b.ad_index);
    // Deliberately narrower than deriveStatus: the media landing is the thing a
    // lost write destroys. A box that has its image but no CTA is a copy gap the
    // editor already surfaces, not a vanished bind.
    if (box?.asset_id || (box?.cards || []).length > 0) continue;
    if (failedAds.some((f) => f.ad_index === b.ad_index)) continue;
    // Reported as built but isn't there. Something overwrote it.
    filled = Math.max(0, filled - 1);
    failures++;
    failedAds.push({ ad_index: b.ad_index, angle: b.angle?.label || null, reason: "bind_lost" });
    await logEvent({
      level: "error",
      source: "creative-build",
      eventType: "cohort.box_generation_failed",
      message: `Ad ${b.ad_index} was bound but is not in the saved draft`,
      context: { plan_id: planId, ad_index: b.ad_index, reason: "bind_lost" },
      userId,
    }).catch(() => {});
  }

  return {
    filled, requested: openBoxes.length, failures, failedAds, outOfCredits, creditState,
    canceled, abortReason,
  };
}
