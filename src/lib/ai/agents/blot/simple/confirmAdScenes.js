/**
 * confirm_ad_scenes — the owner said go.
 *
 * The moment a drafted scene becomes an APPROVED one (issue #8). Everything the
 * build renders from here on is text a human read first.
 *
 * Deliberately thin. It does not draft, does not render, and does not build: it
 * stamps approval on scenes that already exist as drafts and reports what is still
 * outstanding. Keeping it dumb is what makes the gate auditable — there is exactly
 * one place where "the owner approved this picture" becomes true.
 *
 * ⚠️ A failed write must NOT read as approval. If the persist fails this returns an
 * error and the gate stays shut, because the alternative is a build that renders
 * from text the database never recorded anyone agreeing to.
 */

import { tool } from "ai";
import { z } from "zod";
import {
  readApprovedScenes,
  persistApprovedScenes,
} from "@/lib/ads/creative/approvedScenes";
import {
  redrawsThatNeverHappened,
  scenesDraftedAfterOwnerSpoke,
} from "@/lib/ads/creative/directionAfterDraft";
import { persistStrategyField } from "@/lib/ads/strategy/persistStrategy";
import {
  STATUS as STRATEGY_STATUS,
  SOURCE as STRATEGY_SOURCE,
} from "@/lib/ads/strategy/strategyShape";

export function createConfirmAdScenesTool(context) {
  const { supabase, userId, conversationId, conversation, history } = context;

  return tool({
    description:
      "Record the user's approval of the ad pictures you showed them. Call this ONLY "
      + "after propose_ad_scenes and only when the user has actually said go (\"looks "
      + "good\", \"build it\", \"yes\"). Omit ad_indexes to approve every drafted shot, "
      + "or pass specific ones when they approved some and are still thinking about "
      + "others. After this returns with nothing outstanding you may call "
      + "build_campaign. Never call this to approve a shot the user has not seen.",
    inputSchema: z.object({
      ad_indexes: z.array(z.number().int().min(0)).optional()
        .describe("Which ads the user approved. Omit to approve all drafted shots."),
      // ⚠️ OPTIONAL, AND IT WAS BRIEFLY REQUIRED BY MISTAKE. The gate only fires when
      // Blot CLAIMS a redraw, so an omitted field and an empty one behave identically —
      // requiring it bought no safety and made an omission a hard schema failure on the
      // approval path, which is the worst place to put one. The protection here has
      // never been the field's presence; it is that Blot believes it redrew and says
      // so, and the timestamps disagree.
      redrew: z.array(z.number().int().min(0)).optional()
        .describe(
          "Every ad you told the user you changed or redrew since they last gave direction. "
          + "Pass [] when they asked for nothing and you are simply recording a go-ahead. "
          + "If you said in your reply that a shot was updated, its index BELONGS here — this "
          + "is checked against the shot on file, and describing a change is not making one. "
          + "If you cannot tell whether their message was direction or approval, do not guess "
          + "and do not call this: ask them.",
        ),
    }),
    execute: async ({ ad_indexes, redrew }) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });
      if (!conversationId) return JSON.stringify({ error: "No conversation in scope." });

      const drafted = readApprovedScenes(conversation);
      if (drafted.length === 0) {
        return JSON.stringify({
          error: "There are no drafted shots to approve.",
          suggestion: "Call propose_ad_scenes first and put the shots to the user.",
        });
      }

      const wanted = Array.isArray(ad_indexes) && ad_indexes.length
        ? new Set(ad_indexes)
        : null;
      const targets = wanted ? drafted.filter((s) => wanted.has(s.ad_index)) : drafted;

      if (targets.length === 0) {
        return JSON.stringify({
          error: `No drafted shot for ad(s) ${[...wanted].join(", ")}.`,
          suggestion: "Draft them with propose_ad_scenes before approving.",
        });
      }

      // ⚠️ AN APPROVAL CANNOT REACH FORWARD IN TIME. A shot drafted after the owner
      // last spoke is one they have not seen, so their "build it" was about something
      // else — on 2026-08-18, about three pictures Blot had described but never
      // drafted. Show them the real shots and let them say go to those.
      const unseen = scenesDraftedAfterOwnerSpoke(targets, history);
      if (unseen.length > 0) {
        return JSON.stringify({
          error: "These shots were drafted after the user's last message, so they have not seen them.",
          unseen_ad_indexes: unseen.sort((a, b) => a - b),
          fix:
            "Put the shots you just drafted to the user — one line each, what the picture IS "
            + "in plain language — and wait for their go before calling this again. If you "
            + "described pictures BEFORE drafting them, the ones on file are different from the "
            + "ones they read, so say what changed rather than presenting them as the same.",
        });
      }

      // ⚠️ A REDRAW YOU DESCRIBED IS NOT A REDRAW YOU MADE.
      //
      // Live twice. 2026-08-18: "i want lighter colors for the background" → Blot
      // promised blush and cream, then confirmed the violet shots 22 seconds later.
      // 2026-08-19: "update ad 1, to copy this ad #Automation.png" → Blot read the
      // reference accurately, said "Ad 1 is updated to copy that layout exactly", and
      // never called propose_ad_scenes. Both times the ad shipped wrong.
      //
      // This used to try to spot direction in the owner's WORDING, which missed the
      // second case entirely — no vocabulary list contains "copy" and "branding" and
      // every phrasing anyone might use. And it was solving the wrong problem: Blot
      // understood both requests perfectly and described them back. It just skipped
      // the work. So the model declares what it redrew and the tool checks the shot
      // actually moved.
      const unmade = redrawsThatNeverHappened(targets, history, redrew);
      if (unmade.length > 0) {
        return JSON.stringify({
          error: "You said these shots were redrawn, and the shot on file is still the old one.",
          not_actually_redrawn: unmade.sort((a, b) => a - b),
          fix:
            "Call propose_ad_scenes for each of these NOW, passing `revise` with what the user "
            + "asked for as user_change. Then show them the new shots and confirm those. The "
            + "shot on file is what gets rendered and paid for, so describing the change in "
            + "your reply changes nothing.",
        });
      }

      const approvedAt = new Date().toISOString();
      const result = await persistApprovedScenes({
        supabase, userId, conversationId, conversation,
        scenes: targets.map((s) => ({ ...s, approved_at: approvedAt })),
      });

      // A write that didn't land is NOT an approval. Verify against the state itself
      // rather than trusting the persist flags: the one time this broke, persist
      // reported a benign "no_change" while approved_at stayed null, and this tool
      // cheerfully reported the ads as still-unapproved — which sent Blot back to
      // re-draft them, forever. Whether the stamp is actually ON the scene is the
      // only question that matters, so ask exactly that.
      const after = readApprovedScenes(conversation);
      const targetIndexes = targets.map((s) => s.ad_index);
      const unstamped = targetIndexes.filter(
        (i) => !after.find((s) => s.ad_index === i)?.approved_at,
      );
      if (unstamped.length > 0) {
        return JSON.stringify({
          error: `Couldn't record the approval for ad(s) ${unstamped.sort((a, b) => a - b).join(", ")}.`
            + (result.skipped ? ` (${result.skipped})` : ""),
          suggestion:
            "The approval did NOT save. Tell the user it didn't save and ask them to "
            + "confirm once more. Do NOT re-draft the shots — they are unchanged and "
            + "still on file, and re-drafting would replace what the user just read.",
        });
      }

      const stillDraft = after.filter((s) => !s.approved_at).map((s) => s.ad_index);

      /**
       * ## ⚠️ ONTO THE STRATEGY DOCUMENT, AND ONLY FROM THE VERIFIED STATE
       *
       * Read back off `after`, never off what this call was asked to approve. The one
       * time this broke, persist reported a benign "no_change" while `approved_at`
       * stayed null — so the argument list said approved and the record said draft.
       * Writing the document from the arguments would put that same lie somewhere new,
       * and this one cascades: `scenes` is what build_campaign's picture gate reads.
       *
       * ⚠️ SETTLED ONLY WHEN EVERY SHOT HAS A STAMP. A cohort with ad 3 still in draft
       * is not an approved set, and the build gate applies exactly this rule — so the
       * field must agree with it rather than claim a partial yes.
       */
      const productId = conversation?.metadata?.active_product_id || null;
      if (productId) {
        const allApproved = after.length > 0 && after.every((s) => s.approved_at);
        await persistStrategyField({
          supabase, userId, conversationId, conversation,
          productId, name: "scenes", value: after,
          status: allApproved ? STRATEGY_STATUS.SETTLED : STRATEGY_STATUS.PROPOSED,
          source: allApproved ? STRATEGY_SOURCE.OWNER_AGREED : STRATEGY_SOURCE.BLOT_PROPOSED,
        }).catch(() => null);
      }

      return JSON.stringify({
        approved_ad_indexes: targets.map((s) => s.ad_index).sort((a, b) => a - b),
        ...(stillDraft.length ? { awaiting_approval: stillDraft.sort((a, b) => a - b) } : {}),
        say_to_user: stillDraft.length
          ? `Ad(s) ${stillDraft.join(", ")} are still unapproved. Put those to the user before building.`
          : "Every shot is approved. You may call build_campaign now. Keep your reply short — the build is about to run.",
      });
    },
  });
}
