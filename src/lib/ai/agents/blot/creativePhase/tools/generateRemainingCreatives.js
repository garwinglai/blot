/**
 * generate_remaining_creatives — the generate-all gear.
 *
 * Once the user is happy with the direction of the first few hand-curated ads,
 * Blot calls this to fill EVERY remaining open box in one go. For each
 * non-complete box it generates image + copy (the same fused engine as the
 * curate gear), saves the image to assets, and binds the whole ad into the box
 * — no per-card click needed. The "generate all" ask IS the bulk yes; the
 * staged editor is the safety net for swapping any the user doesn't like.
 *
 * Runs in the background (like runBatch) and writes each box as it completes,
 * so the CreativesTab fills in live via its poll and the work is resumable —
 * re-calling fills whatever is still open. Flips status generating →
 * ready_for_edit and drops a completion message when done.
 *
 * Reference images: resolved from the plan's product (the seed). Approved
 * boxes already carry the user's taste in the angles + copy direction; image
 * style-seeding from approved boxes is a follow-up.
 */

import { tool } from "ai";
import { z } from "zod";
import {
  verifyPlan, resolvePlanId, loadDraft, writeDraft, patchPhaseState,
} from "./sharedHelpers";
import { PHASE_STATUSES } from "../phaseState";
import { deriveStatus, applyBind } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { generateOneCreative } from "../generation/generateOneCreative";
import { copyFromGeneratedAd } from "../generation/buildCreativeContext";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { buildCohortCreatives } from "../generation/buildCohortCreatives";
import { isUnifiedCreativeBuildEnabled } from "../flag";

export function createGenerateRemainingCreativesTool(ctx) {
  const { supabase, userId } = ctx;
  return tool({
    description:
      "Fill EVERY remaining open ad box in one go — the generate-all gear. Call this once " +
      "the user is happy with the direction of the first hand-curated ads and wants the rest " +
      "built ('do the rest', 'generate them all', 'fill in the others'). Each remaining box " +
      "gets image + copy generated and committed automatically (no per-card click). Runs in " +
      "the background; the editor fills in live and a message announces completion. Your " +
      "reply for THIS turn should be brief ('Building the rest now — they'll fill in on the " +
      "left as each one lands.').",
    inputSchema: z.object({
      style_note: z
        .string()
        .optional()
        .describe("Optional image direction to carry across all remaining ads (e.g. 'keep the bright outdoor look')."),
    }),
    execute: async ({ style_note }) => {
      // Creative-phase pins the plan on ctx. In the planning chat (post
      // build_campaign), there's no creativePhasePlanId — fall back to the most
      // recent plan for THIS conversation so "rerun the failed ad" works right
      // where the completion message lives.
      const resolved = resolvePlanId(ctx);
      let planId = resolved.planId || null;
      if (!planId && ctx?.conversationId) {
        const { data: recent } = await supabase
          .from("campaign_plans")
          .select("id")
          .eq("conversation_id", ctx.conversationId)
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        planId = recent?.id || null;
      }
      if (!planId) return resolved.error || JSON.stringify({ error: "no_plan_in_context" });

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });
        const plan = auth.plan;
        const product = plan?.plan_data?.product || null;

        const { creatives } = await loadDraft(supabase, userId, planId);
        const openBoxes = (creatives || []).filter((c) => deriveStatus(c) !== "complete");
        if (openBoxes.length === 0) {
          return JSON.stringify({ ok: true, nothing_to_do: true, hint: "Every ad is already complete." });
        }

        // Unified build path: fan out with bounded concurrency and NO
        // pre-approved-seed requirement (buildCohortCreatives builds the first
        // ads too, honoring each box's provided-image mode). Keeps this tool's
        // lifecycle framing — flip to generating, run in the background, settle
        // to ready_for_edit + announce. The legacy sequential loop below stays
        // the live fallback while the flag is off.
        if (isUnifiedCreativeBuildEnabled()) {
          await patchPhaseState(supabase, userId, planId, {
            status: PHASE_STATUSES.GENERATING,
            generation_progress: {
              total: (creatives || []).length,
              completed: (creatives || []).length - openBoxes.length,
              current_angle: null,
              started_at: new Date().toISOString(),
            },
          });

          Promise.resolve().then(async () => {
            let filled = 0;
            let requested = null;
            try {
              const res = await buildCohortCreatives({
                ctx, supabase, userId, planId, plan, product, styleNote: style_note || null,
              });
              filled = res?.filled || 0;
              if (Number.isInteger(res?.requested)) requested = res.requested;
            } catch (err) {
              console.error("[generate_remaining_creatives] unified build failed", {
                plan_id: planId, error: err?.message,
              });
            }
            await patchPhaseState(supabase, userId, planId, { status: PHASE_STATUSES.READY_FOR_EDIT });
            await insertCompletionMessage({ supabase, planId, filled, requested });
            console.log("[generate_remaining_creatives] unified done", { plan_id: planId, filled });
          }).catch((err) => console.error("[generate_remaining_creatives] unified background unhandled", {
            plan_id: planId, err: err?.message,
          }));

          return JSON.stringify({ ok: true, started: true, remaining: openBoxes.length });
        }

        // Seed from the images the user ALREADY approved (the complete boxes) —
        // never the asset library. This carries the style the user blessed into
        // the rest. If nothing's approved yet, there's no seed to match.
        const approvedAssetIds = [
          ...new Set(
            (creatives || [])
              .filter((c) => deriveStatus(c) === "complete" && c.asset_id)
              .map((c) => c.asset_id),
          ),
        ];
        const assetUrlMap = await resolveAssetUrls(supabase, userId, approvedAssetIds);
        const productImageUrls = approvedAssetIds.map((id) => assetUrlMap[id]).filter(Boolean);
        if (productImageUrls.length === 0) {
          return JSON.stringify({
            error: "no_approved_seed",
            hint: "Build and approve at least one creative with the user first (they click 'Use this creative'), so the rest can match that style. Don't pull from the asset library.",
          });
        }

        // Flip to generating + seed progress so the UI shows the batch running.
        await patchPhaseState(supabase, userId, planId, {
          status: PHASE_STATUSES.GENERATING,
          generation_progress: {
            total: (creatives || []).length,
            completed: (creatives || []).length - openBoxes.length,
            current_angle: null,
            started_at: new Date().toISOString(),
          },
        });

        // Background fill — build the (expensive) copy context once and reuse
        // it across every box. Write each box as it lands (resumable).
        Promise.resolve().then(async () => {
          let filled = 0;
          try {
            const brandKit = await buildBrandKit(supabase, userId);
            const creativeCtx = await buildCreativePhaseContext({
              supabase, userId, brandKit, plan, product, proposed: null,
            });

            for (const box of openBoxes) {
              try {
                const { imageResult, generatedCopy, error } = await generateOneCreative({
                  ctx, supabase, userId, plan, product,
                  angle: box.angle,
                  adIndex: box.ad_index,
                  productImageUrls,
                  // style_note is a consistent-look OVERLAY, not the whole scene —
                  // each box still gets its own angle-specific art direction.
                  styleNote: style_note || null,
                  creativeCtx,
                });
                if (error || !imageResult?.ok) {
                  console.warn("[generate_remaining_creatives] box gen failed", {
                    plan_id: planId, ad_index: box.ad_index, error: error || imageResult?.error,
                  });
                  continue;
                }

                const saved = await saveImageToAssets({
                  imageUrl: imageResult.url,
                  fileName: `creative-${planId.slice(0, 8)}-ad${box.ad_index}`,
                  userId,
                  supabase,
                  category: "lifestyle",
                  sourceUrl: imageResult.url,
                });
                if (!saved.success || !saved.data?.id) {
                  console.warn("[generate_remaining_creatives] asset save failed", {
                    plan_id: planId, ad_index: box.ad_index, error: saved.error,
                  });
                  continue;
                }

                // Re-load + bind by ad_index so concurrent edits aren't clobbered.
                const { creatives: cur, locked_state } = await loadDraft(supabase, userId, planId);
                const idx = (cur || []).findIndex((c) => c?.ad_index === box.ad_index);
                if (idx === -1) continue;
                cur[idx] = applyBind(cur[idx], {
                  angle: box.angle,
                  asset_id: saved.data.id,
                  copy: copyFromGeneratedAd(generatedCopy),
                  cta: generatedCopy?.cta || null,
                });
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
              } catch (boxErr) {
                console.warn("[generate_remaining_creatives] box threw", {
                  plan_id: planId, ad_index: box.ad_index, error: boxErr?.message,
                });
              }
            }
          } catch (loopErr) {
            console.error("[generate_remaining_creatives] loop failed", {
              plan_id: planId, error: loopErr?.message,
            });
          }

          // Settle to ready_for_edit and announce, regardless of partial fills
          // (any box that failed stays open and a re-call resumes it).
          await patchPhaseState(supabase, userId, planId, { status: PHASE_STATUSES.READY_FOR_EDIT });
          await insertCompletionMessage({ supabase, planId, filled, requested: openBoxes.length });
          console.log("[generate_remaining_creatives] done", { plan_id: planId, filled, requested: openBoxes.length });
        }).catch((err) => console.error("[generate_remaining_creatives] background unhandled", { plan_id: planId, err: err?.message }));

        return JSON.stringify({ ok: true, started: true, remaining: openBoxes.length });
      } catch (err) {
        console.error("[creativePhase:tool] generate_remaining_creatives failed", {
          plan_id: planId, error: err?.message,
        });
        return JSON.stringify({ error: err?.message || "generate_remaining_failed" });
      }
    },
  });
}

export async function insertCompletionMessage({ supabase, planId, filled, requested = null }) {
  try {
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("conversation_id")
      .eq("id", planId)
      .maybeSingle();
    const conversationId = plan?.conversation_id || null;
    if (!conversationId) return;
    const adWord = filled === 1 ? "ad" : "ads";
    // How many boxes came up empty. Every ad that generates ships (no quality
    // judge) — a left-open box now means generation itself hit a snag (art
    // direction or image error), so surface the truth and offer a retry.
    const failed = Number.isInteger(requested) ? Math.max(0, requested - filled) : 0;
    let content;
    if (filled === 0) {
      content = `I couldn't build the ads just now. Something hiccuped on my end while generating, nothing to do with your product. Say "try again" and I'll rerun it, or tell me an angle and we'll start one together.`;
    } else if (failed > 0) {
      const failWord = failed === 1 ? "ad" : "ads";
      content = `I built ${filled} of ${requested} ${adWord} and loaded them in the editor on the left. ${failed} ${failWord} hit a snag while generating and came up empty — say "try again" and I'll rerun just ${failed === 1 ? "it" : "those"}, or we can build ${failed === 1 ? "it" : "them"} together one at a time.`;
    } else {
      content = `Done — I built the ${filled} ${adWord} and they're loaded in the editor on the left. Click any ad to review or refine it with me. When they look right, approve them and push to Meta.`;
    }
    await supabase.from("chat_messages").insert({
      conversation_id: conversationId,
      role: "assistant",
      content,
      metadata: { mode: "build", system_inserted: "generate_remaining_complete" },
    });
  } catch (err) {
    console.warn("[generate_remaining_creatives] completion message threw", { plan_id: planId, error: err?.message });
  }
}
