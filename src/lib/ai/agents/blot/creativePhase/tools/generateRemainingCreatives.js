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
 * Reference images: always the plan's real product photo (or a box's own
 * provided image). Prior generated ads are never reused as a reference — doing
 * that made each new ad a re-render of the last one.
 */

import { tool } from "ai";
import { z } from "zod";
import {
  verifyPlan, resolvePlanId, loadDraft, patchPhaseState,
} from "./sharedHelpers";
import { PHASE_STATUSES } from "../phaseState";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";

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
        .describe(
          "OPTIONAL, and only when the USER asked for a specific look to carry across the rest — pass it in THEIR words (e.g. they said 'keep the bright outdoor look'). " +
          "Omit it otherwise. Do NOT write your own art direction here: an aesthetic you invent ('bright, airy, modern, clean natural light') goes straight into the image prompt and flattens every remaining ad into the same shot. " +
          "With no note, each ad is briefed from its own angle and the image model designs the look, which is the better default.",
        ),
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
        const product = getPlanProductForCreative(plan?.plan_data);

        const { creatives } = await loadDraft(supabase, userId, planId);
        const openBoxes = (creatives || []).filter((c) => deriveStatus(c) !== "complete");
        if (openBoxes.length === 0) {
          return JSON.stringify({ ok: true, nothing_to_do: true, hint: "Every ad is already complete." });
        }

        // Fan out with bounded concurrency and NO pre-approved-seed requirement:
        // buildCohortCreatives builds the first ads too, honoring each box's
        // provided-image mode. This tool owns the lifecycle framing — flip to
        // generating, run in the background, settle to ready_for_edit + announce.
        await patchPhaseState(supabase, userId, planId, {
          status: PHASE_STATUSES.GENERATING,
          // Clear a Stop from a previous run, else this build cancels itself.
          canceled_at: null,
          // Fresh build: forget an earlier build's failed attempts, and hand the
          // user's look note to whichever run ends up doing the work.
          barren_attempts: 0,
          generation_lease: null,
          generation_style_note: style_note || null,
          generation_progress: {
            total: (creatives || []).length,
            completed: (creatives || []).length - openBoxes.length,
            current_angle: null,
            started_at: new Date().toISOString(),
          },
        });

        // No background promise here any more. Flipping the status IS the
        // handoff — the work is a durable fact and runGeneration owns executing
        // it, inside a request that stays open. The detached promise this
        // replaces died with its chat response and left the draft wedged on
        // `generating`; see generationLease.js.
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

export async function insertCompletionMessage({ supabase, planId, filled, requested = null, outOfCredits = false, canceled = false }) {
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
    // Credits ran out mid-build. Say exactly that, and say the two things the
    // owner needs to know: the ads that finished are theirs, and the ones that
    // didn't cost them nothing (a refused generation is refunded at the source).
    // "Some ads hit a snag" would send them hunting for a problem that isn't one.
    // The owner pressed Stop. The unbuilt ads aren't a failure and weren't
    // charged, so don't offer a retry as if something broke — just say where
    // things stand and leave the next move to them.
    if (canceled) {
      content = filled > 0
        ? `Stopped. I'd already built ${filled} ${adWord} and ${filled === 1 ? "it's" : "they're"} saved in the editor on the left. Say "finish the rest" whenever you want the others, or tell me what to change first.`
        : `Stopped, nothing was built. You weren't charged for the ads that didn't generate. Tell me what you'd like to change and we'll go again.`;
    } else if (outOfCredits) {
      const built = filled > 0
        ? `I built ${filled} of ${requested} ${adWord} before that, and ${filled === 1 ? "it's" : "they're"} saved in the editor on the left. `
        : "";
      content = `I stopped building because you ran out of credits. ${built}You weren't charged for the ${failed === 1 ? "ad" : "ads"} that didn't generate. Add credits and say "try again" and I'll finish the rest.`;
    } else if (filled === 0) {
      content = `I couldn't build the ads just now. Something hiccuped on my end while generating, nothing to do with your product. Say "try again" and I'll rerun it, or tell me an angle and we'll start one together.`;
    } else if (failed > 0) {
      const failWord = failed === 1 ? "ad" : "ads";
      content = `I built ${filled} of ${requested} ${adWord} and loaded them in the editor on the left. ${failed} ${failWord} hit a snag while generating and came up empty. Say "try again" and I'll rerun just ${failed === 1 ? "it" : "those"}, or we can build ${failed === 1 ? "it" : "them"} together one at a time.`;
    } else {
      // ⚠️ `they're` USED TO BE HARDCODED HERE while the noun above went singular,
      // so a one-ad build read "the 1 ad ... they're" and looked like a bug in the
      // one sentence that is supposed to say the build worked.
      const it = filled === 1 ? "it's" : "they're";
      const them = filled === 1 ? "it" : "them";
      content = `Your ${filled} ${adWord} ${filled === 1 ? "is" : "are"} ready, and ${it} in the editor on the left. Click ${filled === 1 ? "it" : "any ad"} to check ${them} or change ${them} with me. When ${filled === 1 ? "it looks" : "they look"} right, click Review, then Launch as Drafts in Meta. Everything goes to Meta paused, so nothing spends until you turn it on.`;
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
