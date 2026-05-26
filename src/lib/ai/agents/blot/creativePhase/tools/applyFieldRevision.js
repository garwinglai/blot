/**
 * apply_field_revision — direct per-field regen, no approval card.
 *
 * Architectural shape: chat LLM provides INTENT, server-side generator
 * provides PRODUCTION. The tool input is just `{ ad_index?, fields[] }` —
 * the model never dictates the new copy. The new values are produced by
 * regenerateFields() which runs the same brand/voice/angle context
 * pipeline runBatch uses for initial generation, just scoped to a
 * subset of fields.
 *
 * Why: when the chat LLM dictated values, its thin Phase-4 context
 * (plan summary + cohort counts, no brand voice anchors, no angle
 * detail) produced regen copy that drifted off-angle and off-tone. The
 * fix isn't to bloat the chat prompt; it's to keep the chat prompt
 * lean and route production to the generator that already has the
 * right context. Same separation runBatch already uses.
 *
 * Different from propose_field_revision: that tool emits a pending_action
 * payload which renders an approval card. This tool writes immediately
 * to creative_cohort_drafts.
 *
 * Different from regenerate_single_ad: that redoes EVERY unlocked
 * field on the ad. This regenerates a chosen subset.
 *
 * ad_index falls back to ctx.activeAdIndex when omitted.
 */

import { tool } from "ai";
import { z } from "zod";
import { applyRowUpdate, mergeCopy } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { verifyPlan, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";
import { regenerateFields } from "../generation/regenerateFields";

const ALLOWED_FIELDS = ["headline", "primary_text", "primary_text_short", "cta", "description"];

export function createApplyFieldRevisionTool(ctx) {
  const { supabase, userId, activeAdIndex } = ctx;
  return tool({
    description:
      "Regenerate one or more fields on a single ad, writing the new values directly to the editor (NO approval card). " +
      "The model only provides INTENT (which fields to regenerate) — the new copy is produced server-side using the same " +
      "brand voice, angle, and authority hierarchy the initial generation used, so the regen stays on-tone and on-angle. " +
      "Use whenever the user explicitly asks to 'regenerate', 'redraft', or 'redo' specific fields. For 'what if you " +
      "changed X to Y' suggestions where the user should approve before commit, use propose_field_revision instead.",
    inputSchema: z.object({
      ad_index: z.number().int().min(0).optional(),
      fields: z
        .array(z.enum(ALLOWED_FIELDS))
        .min(1)
        .describe("Subset of fields to regenerate on this ad. Server generates the new values."),
    }),
    execute: async ({ ad_index, fields }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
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

        // Load the current draft and target creative.
        const { data: draft, error: loadErr } = await supabase
          .from("creative_cohort_drafts")
          .select("id, plan_id, user_id, creatives, locked_state")
          .eq("plan_id", planId)
          .eq("user_id", userId)
          .maybeSingle();
        if (loadErr) return JSON.stringify({ error: loadErr.message });
        if (!draft) return JSON.stringify({ error: "draft_not_found" });

        const idx = (draft.creatives || []).findIndex((c) => c?.ad_index === resolvedIndex);
        if (idx === -1) {
          return JSON.stringify({
            error: "ad_index_not_found",
            ad_index: resolvedIndex,
          });
        }
        const target = draft.creatives[idx];

        // Differentiation context: prior ads in the SAME angle, excluding
        // the one we're regenerating. Mirrors what runBatch passes.
        const sameAngleAds = (draft.creatives || []).filter(
          (c) =>
            c.ad_index !== resolvedIndex &&
            c.angle?.label &&
            target.angle?.label &&
            c.angle.label === target.angle.label,
        );

        // Production step: server-side LLM call with rich context.
        // Returns ONE strong value per requested field.
        const { values: newValues } = await regenerateFields({
          supabase, userId,
          plan: auth.plan,
          creative: target,
          fields,
          priorAdsInAngle: sameAngleAds,
        });

        const copyPatch = {};
        const scalarPatches = [];
        // Resolve primary_text slot writes together so a single regen call
        // that touches both primary_text and primary_text_short produces a
        // coherent primary_texts array — without this, the second write
        // would clobber the first.
        const newPrimaryLong = newValues.primary_text;
        const newPrimaryShort = newValues.primary_text_short;
        const touchesPrimary = newPrimaryLong != null || newPrimaryShort != null;
        if (touchesPrimary) {
          const existing = target.copy?.primary_texts || [];
          const long = newPrimaryLong != null ? newPrimaryLong : (existing[0]?.text || null);
          const short = newPrimaryShort != null ? newPrimaryShort : (existing[1]?.text || null);
          const arr = [];
          if (long) arr.push({ text: long, length: long.length });
          if (short) arr.push({ text: short, length: short.length });
          copyPatch.primary_texts = arr;
        }
        for (const f of fields) {
          const v = newValues[f];
          if (v == null) continue;
          if (f === "headline") {
            copyPatch.headlines = String(v).trim() ? [{ text: v, length: v.length }] : [];
          } else if (f === "description") {
            copyPatch.descriptions = String(v).trim() ? [{ text: v, length: v.length }] : [];
          } else if (f === "cta") {
            scalarPatches.push({ row_key: "cta", value: v });
          }
          // primary_text + primary_text_short handled above.
        }

        let updatedCreative = { ...target };
        if (Object.keys(copyPatch).length > 0) {
          updatedCreative = applyRowUpdate(updatedCreative, "copy", mergeCopy(updatedCreative.copy, copyPatch));
        }
        for (const p of scalarPatches) {
          updatedCreative = applyRowUpdate(updatedCreative, p.row_key, p.value);
        }

        // Field-regen produces a flat primary_text with no slot breakdown.
        // If the user regenerated primary_text in isolation, the previously
        // stored breakdown no longer maps to the new text — null it out so
        // downstream (per-slot regen, future visible slot editor) doesn't
        // treat a stale plan as authoritative. Full re-roll (regenerateAd)
        // is the path that produces a fresh breakdown.
        if (newPrimaryLong != null) {
          updatedCreative.primary_text_breakdown = null;
        }

        // Clear stale variants + legacy hook field from prior generations.
        updatedCreative.variants = null;
        updatedCreative.hook = null;

        const updatedCreatives = [...draft.creatives];
        updatedCreatives[idx] = updatedCreative;

        const { error: saveErr } = await supabase
          .from("creative_cohort_drafts")
          .update({ creatives: updatedCreatives })
          .eq("id", draft.id);
        if (saveErr) return JSON.stringify({ error: saveErr.message });

        return JSON.stringify({
          ok: true,
          ad_index: resolvedIndex,
          applied_fields: fields,
        });
      } catch (err) {
        return JSON.stringify({ error: err?.message || "apply_field_revision_failed" });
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
