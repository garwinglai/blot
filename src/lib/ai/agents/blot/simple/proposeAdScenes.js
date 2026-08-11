/**
 * propose_ad_scenes — draft the PICTURE for each ad and put it to the owner.
 *
 * The second creative gate (issue #8). Agreeing the angles used to be the last
 * word before Blot wrote a ~200-word image prompt alone and spent credits on it.
 * The owner saw the result, not the decision. Three ads shipped wrong because of
 * it: a claim stated four times, a third-party wordmark, a reference brand's logo.
 *
 * This renders NOTHING. It returns the drafted scenes as facts and Blot puts them
 * in chat as a short summary block; the owner replies in their own words ("make the
 * card show the refund", "keep it", "go"). Same shape as ask_redraw_options, and
 * the same reason: four fixed rows is a poll, and someone with a specific picture in
 * mind can say it in one sentence.
 *
 * ## ⚠️ N ads means N SEPARATE art-director calls
 *
 * angleDirection.js records the failure this avoids: one call that saw every angle
 * at once anchored, and the whole set came back as the same flat shot. So this fans
 * out one call per ad, each told which registers its siblings took, and never asks a
 * single call to write N scenes. Concurrency is fine; a shared prompt is not.
 *
 * ## What the owner sees
 *
 * The SCENE only — the concrete description of the picture. Not the render tail
 * (`Square 1:1 crop`, hex codes, the trademark line), which is machine plumbing and
 * reads as a bug. renderCreative appends that after approval.
 */

import { tool } from "ai";
import { z } from "zod";
import { artDirectAd } from "@/lib/ai/agents/blot/creativePhase/generation/artDirectAd";
import { registerForAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/buildArtDirectorPrompt";
import { resolveBusinessType } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";
import { angleHash, readApprovedScenes, persistApprovedScenes } from "@/lib/ads/creative/approvedScenes";
import { fetchProductGrounding } from "@/lib/ai/shared/productImages";

const MAX_ADS = 12;

/** One ad's angle, as the LLM hands it over. Mirrors angleProposalSchema's core. */
const adSceneInputSchema = z.object({
  ad_index: z.number().int().min(0).describe("0-based position of this ad in the set."),
  angle_label: z.string().min(1).describe("The angle this ad argues, as agreed with the user."),
  hook: z.string().optional().describe("The approved opening line this ad's copy leads with."),
  buyer_reason: z.string().optional().describe("The distinct reason THIS buyer acts."),
  awareness_level: z.string().optional(),
});

export function createProposeAdScenesTool(context) {
  const { supabase, userId, conversationId, conversation } = context;

  return tool({
    description:
      "Draft the PICTURE for each ad and show it to the user before anything renders. "
      + "Call this AFTER the angles are agreed and BEFORE build_campaign — the build "
      + "generates from approved scenes and invents nothing, so a campaign cannot be "
      + "built until this has been through. Returns one scene per ad as plain text: "
      + "post them in chat as a short summary block (one line of what the picture is "
      + "per ad) and ask if they want anything changed. Do NOT paste the raw text "
      + "verbatim if it runs long — summarize the shot in your own words, faithfully. "
      + "When the user asks to change one ad, call this again with `revise` naming "
      + "that ad and what they said; only that ad is re-drafted. When they say go, "
      + "call confirm_ad_scenes.",
    inputSchema: z.object({
      ads: z.array(adSceneInputSchema).min(1).max(MAX_ADS).optional()
        .describe("Every ad in the set, with its agreed angle. Required on the FIRST draft."),
      revise: z.object({
        ad_index: z.number().int().min(0),
        user_change: z.string().min(1)
          .describe("What the user asked for, in their words. Passed to the art director as a lock."),
      }).optional()
        .describe("Re-draft ONE ad after feedback. The others are untouched."),
      product_id: z.string().optional()
        .describe("The campaign's product, so the art director can see its photo."),
    }),
    execute: async ({ ads, revise, product_id }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const existing = readApprovedScenes(conversation);

      // A revision needs the angle it was drafted against, which the caller may not
      // repeat. Fall back to the stored label so a one-ad tweak doesn't require
      // re-sending the whole set.
      let targets = Array.isArray(ads) ? ads : [];
      if (revise) {
        const fromArgs = targets.find((a) => a.ad_index === revise.ad_index);
        const stored = existing.find((s) => s.ad_index === revise.ad_index);
        if (!fromArgs && !stored) {
          return JSON.stringify({
            error: `No ad ${revise.ad_index} to revise.`,
            suggestion: "Draft the full set first by passing `ads`.",
          });
        }
        targets = [fromArgs || { ad_index: revise.ad_index, angle_label: stored.angle_label || "" }];
      }
      if (targets.length === 0) {
        return JSON.stringify({
          error: "No ads to draft.",
          suggestion: "Pass `ads` with one entry per ad and its agreed angle.",
        });
      }

      // ⚠️⚠️ THE RE-DRAFT LOOP GUARD. This is the whole reason this block exists.
      //
      // `toMessages()` rebuilds history as {role, content} only, so TOOL RESULTS NEVER
      // REACH THE NEXT TURN — Blot has no memory of having called this tool
      // (project_tool_results_dont_survive_turns). Observed live: the owner said
      // "looks good", Blot re-called propose_ad_scenes instead of confirm_ad_scenes,
      // re-drafted both ads, and asked again. Forever. Every lap spent N paid
      // artDirectAd calls, and because they run at temperature 0.9 the pictures
      // changed every time, so the owner could never approve the thing they'd read.
      //
      // The [AD PICTURES] prompt block gives the model that memory back, but a prompt
      // is not a guard — this repo already learned that the hard way with the
      // generate_ad question flow. So the tool refuses to redraw: a plain call with
      // live drafts already on file returns THOSE, unchanged and unpaid for, and
      // points at confirm_ad_scenes. Only an explicit `revise` redraws.
      if (!revise) {
        const live = targets.every((ad) => {
          const stored = existing.find((s) => s.ad_index === ad.ad_index);
          if (!stored?.scene) return false;
          const currentHash = angleHash({
            label: ad.angle_label,
            hook: ad.hook || null,
            buyer_reason: ad.buyer_reason || null,
          });
          // A drafted scene is only reusable while it still argues the same thing.
          return !stored.angle_hash || stored.angle_hash === currentHash;
        });
        if (live) {
          const already = targets.map((ad) => {
            const stored = existing.find((s) => s.ad_index === ad.ad_index);
            return { ad_index: ad.ad_index, angle_label: ad.angle_label, scene: stored.scene };
          });
          const pending = already.filter(
            (a) => !existing.find((s) => s.ad_index === a.ad_index)?.approved_at,
          );
          return JSON.stringify({
            scenes: already,
            already_drafted: true,
            awaiting: pending.length ? "user_confirmation" : "nothing",
            say_to_user: pending.length
              ? "These shots were ALREADY drafted and shown to the user — they are unchanged, "
                + "and no new ones were written. Do NOT describe them again. If the user has just "
                + "approved them (\"looks good\", \"go\", \"good to go\"), call confirm_ad_scenes "
                + "NOW. If they asked for a change, call propose_ad_scenes again with `revise` for "
                + "that one ad. If they said something else, answer it without re-drafting."
              : "These shots are already approved. Call build_campaign.",
          });
        }
      }

      const brandKit = context.brandKit || null;
      const business = {
        name: brandKit?.business_name || null,
        industry: brandKit?.industry || null,
        audience: brandKit?.target_audience || null,
      };
      const grounded = await fetchProductGrounding(supabase, userId, product_id || null);
      const hasProductPhoto = Boolean(grounded?.image_url);
      const businessType = resolveBusinessType({ industry: business.industry, hasProductPhoto });

      // Slots are known before any call runs, so every ad can be told what the
      // others took — the thing that actually spreads a set under concurrency.
      const allIndexes = (Array.isArray(ads) && ads.length ? ads : targets).map((a) => a.ad_index);

      // ⚠️ ONE CALL PER AD. See the file header: a single call shown every angle
      // anchors and returns the same shot N times.
      const drafted = await Promise.all(targets.map(async (ad) => {
        const angle = {
          label: ad.angle_label,
          hook: ad.hook || null,
          buyer_reason: ad.buyer_reason || null,
          awareness_level: ad.awareness_level || null,
        };
        const peers = [...new Set(allIndexes.filter((i) => i !== ad.ad_index)
          .map((i) => registerForAdIndex(i, businessType)))]
          .filter((r) => r !== registerForAdIndex(ad.ad_index, businessType));

        const directed = await artDirectAd({
          product: grounded ? { title: grounded.title, description: grounded.description } : null,
          business,
          angle,
          brand: brandKit?.visual || null,
          assignedRegister: registerForAdIndex(ad.ad_index, businessType),
          peerRegisters: peers,
          // The user's own words are a lock, the same contract the chat path has.
          userScene: revise?.user_change || null,
          // On a revision, the shot being replaced is the strongest anti-repetition
          // signal there is — without it a redraw re-runs an identical brief.
          replacingDirection: revise
            ? existing.find((s) => s.ad_index === ad.ad_index)?.scene || null
            : null,
          productImageUrls: grounded?.image_url ? [grounded.image_url] : [],
        });

        if (!directed?.prompt) return { ad_index: ad.ad_index, error: "draft_failed" };
        return {
          ad_index: ad.ad_index,
          angle_label: ad.angle_label,
          angle_hash: angleHash(angle),
          scene: directed.prompt,
          summary: directed.summary || null,
          source: revise ? "user_edited" : "blot",
        };
      }));

      const ok = drafted.filter((d) => !d.error);
      const failed = drafted.filter((d) => d.error).map((d) => d.ad_index);
      if (ok.length === 0) {
        return JSON.stringify({
          error: "Couldn't draft the shots.",
          suggestion: "Tell the user the art direction pass failed and offer to try again.",
        });
      }

      // Stored as DRAFTS, not approvals: the gate closes in confirm_ad_scenes only.
      // Parking them here is what lets the user say "go" next turn without the model
      // retyping a 200-word prompt — the same server-side-resolution principle that
      // keeps signed urls and asset ids out of tool JSON.
      await persistApprovedScenes({
        supabase, userId, conversationId, conversation,
        scenes: ok.map((s) => ({ ...s, approved_at: null })),
      });

      return JSON.stringify({
        scenes: ok.map((s) => ({
          ad_index: s.ad_index,
          angle_label: s.angle_label,
          // The SCENE is what the owner reviews. No render tail: that is appended
          // after approval and reads as a bug if shown.
          scene: s.scene,
          one_line: s.summary,
        })),
        ...(failed.length ? { failed_ad_indexes: failed } : {}),
        awaiting: "user_confirmation",
        say_to_user:
          "Put these to the user NOW as a short block — one ad per line, what the picture "
          + "IS in plain language, no hex codes and no crop/watermark talk. Then ask if they "
          + "want anything changed, and STOP. Do not call build_campaign in this turn. "
          + "If they name a change, call propose_ad_scenes again with `revise`. If they say "
          + "go, call confirm_ad_scenes."
          + (failed.length ? ` Ad(s) ${failed.join(", ")} failed to draft — say so and offer a retry.` : ""),
      });
    },
  });
}
