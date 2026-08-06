/**
 * propose_ad_regeneration — regenerate parts of ONE ad and show them for
 * approval instead of writing them.
 *
 * The consent-gated sibling of apply_field_revision. Same production pipeline
 * (server-side generators with the full brand/angle context — the model supplies
 * INTENT, never the copy), but nothing lands on the ad: the new copy and the new
 * picture come back in a pending_action, the card renders them next to what's
 * there today with every part pre-checked, and the user picks what to keep.
 * Approving is what writes (CLAUDE.md human-in-the-loop).
 *
 * This is the tool behind the "Regenerate ad" button in the creative editor, and
 * the one to re-call when the user reacts to a card ("shorter headline", "try a
 * different scene") — each call emits a fresh card, so the conversation and the
 * card stay in step.
 *
 * ad_index is optional — when omitted, falls back to ctx.activeAdIndex (the ad
 * the user is focused on in the staged view), then phase_state.last_active_ad_index.
 */

import { tool } from "ai";
import { z } from "zod";
import { startImageProgress, clearImageProgress } from "../../imageTools/imageProgress";
import { verifyPlan, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";
import { regenerateFields } from "../generation/regenerateFields";
import { regenerateAdMedia } from "../generation/regenerateAdMedia";
import { COPY_FIELDS, buildCopyChange, buildMediaChange } from "../generation/buildRegenerationChanges";

export function createProposeAdRegenerationTool(ctx) {
  const { supabase, userId, activeAdIndex } = ctx;
  return tool({
    description:
      "Regenerate parts of ONE ad and show them to the user for approval. Produces the new " +
      "copy and/or a new picture, then emits an approval card listing each part next to what " +
      "the ad has today, pre-checked, so the user can uncheck the ones they don't want and " +
      "click Approve. NOTHING is written to the ad until they do. " +
      "This is the ONLY way to change an existing ad's copy or picture — there is no tool " +
      "that writes to an ad directly, by design. Use it for any 'regenerate / redraft / redo / " +
      "rewrite / make it shorter / try another' ask, including the Regenerate-ad button in the " +
      "editor. Call it again whenever the user reacts to a card ('shorter headline', 'different " +
      "scene'); the newer card replaces the older one for that ad. " +
      "Set regenerate_media to redraw the ad's picture; its format is preserved (a carousel " +
      "stays a carousel, a video stays a video). " +
      "Do NOT call it to answer a QUESTION. 'Why did you pick that headline?', 'is this too " +
      "long?', 'what does CTR mean' — answer in prose. Every call spends the user's credits, so " +
      "only regenerate when they asked for something different, not when they asked about " +
      "what's already there.",
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      fields: z
        .array(z.enum(COPY_FIELDS))
        .default([])
        .describe("Copy fields to regenerate. The server writes the new values — you only choose which."),
      regenerate_media: z
        .boolean()
        .default(false)
        .describe("Redraw the ad's image (or carousel images, or video) in its existing format."),
    }),
    execute: async ({ ad_index, fields, regenerate_media }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      const copyFields = Array.isArray(fields) ? [...new Set(fields)] : [];
      if (copyFields.length === 0 && !regenerate_media) {
        return JSON.stringify({
          error: "nothing_selected",
          hint: "Pick at least one copy field or set regenerate_media. Ask the user which parts they want redone.",
        });
      }

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const resolvedIndex = await resolveAdIndex({
          explicit: ad_index,
          ctxActive: activeAdIndex,
          supabase, userId, planId,
        });
        if (resolvedIndex == null) {
          return JSON.stringify({
            error: "no_focused_ad",
            hint: "ad_index was omitted and no ad is focused. Ask the user which ad they mean.",
          });
        }

        const { data: draft, error: loadErr } = await supabase
          .from("creative_cohort_drafts")
          .select("creatives")
          .eq("plan_id", planId)
          .eq("user_id", userId)
          .maybeSingle();
        if (loadErr) return JSON.stringify({ error: loadErr.message });
        if (!draft) return JSON.stringify({ error: "draft_not_found" });

        const creatives = draft.creatives || [];
        const box = creatives.find((c) => c?.ad_index === resolvedIndex);
        if (!box) {
          return JSON.stringify({ error: "ad_index_not_found", ad_index: resolvedIndex });
        }

        console.log("[creativePhase:tool] propose_ad_regeneration", {
          plan_id: planId, ad_index: resolvedIndex, fields: copyFields, media: !!regenerate_media,
        });

        // Progress checklist while the slow half runs. Image generation is
        // 60-120s of one opaque tool step; without it the user watches a frozen
        // phrase and can't tell a slow model from a hung turn.
        const steps = [];
        if (regenerate_media) steps.push("Redrawing the ad");
        if (copyFields.length > 0) steps.push("Rewriting the copy");
        const progress = startImageProgress(ctx, [...steps, "Putting the changes up for review"]);

        // Copy and picture are independent, so run them together rather than
        // making the user wait for the sum.
        const [copyResult, mediaResult] = await Promise.all([
          copyFields.length > 0
            ? regenerateFields({
                supabase, userId,
                plan: auth.plan,
                creative: box,
                fields: copyFields,
                // Differentiation context: the other ads on this angle, so the
                // rewrite opens differently instead of restating them.
                priorAdsInAngle: creatives.filter(
                  (c) =>
                    c.ad_index !== resolvedIndex
                    && c.angle?.label
                    && box.angle?.label
                    && c.angle.label === box.angle.label,
                ),
              }).catch((err) => ({ error: err?.message || "copy_regen_failed" }))
            : Promise.resolve(null),
          regenerate_media
            ? regenerateAdMedia({ supabase, userId, planId, plan: auth.plan, box, ctx })
                .catch((err) => ({ error: "media_regen_threw", message: err?.message || "Couldn't redraw that ad." }))
            : Promise.resolve(null),
        ]);

        // Both halves failed (or the only one asked for did) — say so plainly and
        // leave the ad untouched. No card for a proposal with nothing in it.
        const copyFailed = copyFields.length > 0 && (!copyResult || copyResult.error);
        const mediaFailed = regenerate_media && (!mediaResult || mediaResult.error);
        if ((copyFields.length === 0 || copyFailed) && (!regenerate_media || mediaFailed)) {
          progress.clear();
          return JSON.stringify({
            error: "regeneration_failed",
            reason: mediaResult?.message || mediaResult?.error || copyResult?.error || "unknown",
            suggestion: "Tell the user nothing changed on the ad, and why, in one line.",
          });
        }
        progress.advance(steps.length);

        // Every requested copy field gets a row, including ones that came back
        // identical — buildCopyChange flags those rather than dropping them, so
        // the card can't quietly come up short of what the user ticked.
        const changes = copyFields.map((field) =>
          buildCopyChange(box, field, copyResult?.values?.[field]),
        );

        if (mediaResult && !mediaResult.error) {
          const media = await buildMediaChange(supabase, userId, box, mediaResult);
          if (media) changes.push(media);
        }

        const unchanged = changes.filter((c) => c.unchanged).map((c) => c.field);
        const realChanges = changes.length - unchanged.length;

        progress.finish();
        return JSON.stringify({
          ok: true,
          // What the model is allowed to claim. Without these it narrated "all
          // four are ready" over a card that had three rows — the tool has to
          // hand back the shortfall, not just the successes.
          proposed_count: realChanges,
          unchanged_parts: unchanged.length > 0 ? unchanged : undefined,
          copy_failed: copyFailed || undefined,
          media_failed: mediaFailed ? (mediaResult?.message || true) : undefined,
          suggestion:
            unchanged.length > 0
              ? `Name ONLY the parts that actually changed. ${unchanged.join(", ")} came back the same as what's on the ad — say that plainly in the same breath and mention they can hit the redraft button on that row for another take. Never imply a part changed when it didn't.`
              : undefined,
          pending_action: {
            action: "propose_ad_regeneration",
            payload: {
              plan_id: planId,
              ad_index: resolvedIndex,
              changes,
            },
          },
        });
      } catch (err) {
        clearImageProgress(ctx);
        console.error("[creativePhase:tool] propose_ad_regeneration failed", { plan_id: planId, err: err?.message });
        return JSON.stringify({ error: err?.message || "propose_ad_regeneration_failed" });
      }
    },
  });
}

async function resolveAdIndex({ explicit, ctxActive, supabase, userId, planId }) {
  if (typeof explicit === "number" && explicit >= 0) return explicit;
  if (typeof ctxActive === "number" && ctxActive >= 0) return ctxActive;
  try {
    const { phase } = await readPhaseStateOnly(supabase, userId, planId);
    if (typeof phase.last_active_ad_index === "number" && phase.last_active_ad_index >= 0) {
      return phase.last_active_ad_index;
    }
  } catch (_err) {
    /* fall through */
  }
  return null;
}
