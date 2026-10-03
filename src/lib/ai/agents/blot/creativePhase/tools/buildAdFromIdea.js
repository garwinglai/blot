/**
 * build_ad_from_idea: build one of a campaign draft's ads from the idea the owner picked (or Blot's
 * own, on "you pick"). The idea is written into the ad, and the same background build the campaign
 * uses draws it on the v2 road: the ad shows its loading state, the page its generating panel, and
 * editing pauses until it lands (owner call 2026-10-02).
 *
 * ⚠️ STRAIGHT INTO THE DRAFT, NO APPROVAL CARD (owner call 2026-10-02): it is a draft, nothing is
 * live, and the owner chose the idea. Regenerate or delete changes it.
 */
import { tool } from "ai";
import { z } from "zod";
import { readChatAdIdeas, pickIdeas } from "@/lib/ads/creative/v2/chatAdIdeas";
import { chatAdSummary } from "@/lib/ads/creative/v2/adsAlreadyMade";
import { withIdea } from "@/lib/ads/creative/v2/ideaToBox";
import { otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { writeChatIdeas } from "@/lib/ai/agents/blot/imageTools/makeChatAds";
import { startImageProgress } from "@/lib/ai/agents/blot/imageTools/imageProgress";
import { planProduct } from "../generation/writeOpenBoxes";
import { loadDraftAdScope, NO_OPEN_AD } from "./draftAdScope";
import { updateDraft } from "./sharedHelpers";
import { startGeneration } from "./startGeneration";

export function createBuildAdFromIdeaTool(ctx) {
  return tool({
    description:
      "Build one ad on the campaign draft from an idea propose_ad_ideas offered for it ('the second one' is idea_number 2), "
      + "or from Blot's own idea when they said 'you pick'. It writes the idea into the ad and builds it in the editor, "
      + "where it fills in on its own. It does not ask again: they already picked.",
    inputSchema: z.object({
      idea_number: z.number().int().min(1).optional().describe("The idea they picked, by its number. Leave off on 'you pick'."),
      ad_index: z.number().int().min(0).optional().describe("The ad to build (0-based). Defaults to the ad the ideas were offered for."),
      owner_said: z.string().max(400).optional().describe("What they said, quoted, when they changed or described it ('the second one but warmer'). Leave off for a plain pick."),
    }),
    execute: async ({ idea_number, ad_index, owner_said }) => {
      const offered = readChatAdIdeas(ctx?.conversation);
      const draft = await loadDraftAdScope(ctx, { adIndex: Number.isInteger(ad_index) ? ad_index : offered.adIndex });
      if (!draft) return JSON.stringify({ error: "no_draft_in_scope", hint: "There's no campaign draft here. Outside a campaign, use generate_ad." });
      if (draft.error) return JSON.stringify({ error: draft.error });
      if (draft.adIndex == null) return NO_OPEN_AD;

      let idea = null;
      let checkThese = [];
      if (Number.isInteger(idea_number)) {
        if (offered.planId !== draft.planId) return JSON.stringify({ error: "ideas_not_for_this_campaign", hint: "Call propose_ad_ideas for this ad first." });
        idea = pickIdeas(offered.ideas, [idea_number])[0] || null;
        if (!idea) return JSON.stringify({ error: "idea_not_on_record", hint: "Those ideas aren't on record any more. Call propose_ad_ideas for a fresh set." });
      }
      // A pick with a change ("the second one but warmer") is that idea rewritten with the change.
      const changed = idea && String(owner_said || "").trim();
      const ownerSaid = changed ? `${owner_said}. Start from this idea: ${chatAdSummary(idea)}. Picture: ${idea.picture}` : owner_said || null;
      if (changed) idea = null;
      const progress = idea ? null : startImageProgress(ctx, ["Writing the ad"]);
      try {
        if (!idea) {
          const written = await writeChatIdeas(ctx, {
            product: planProduct(draft.plan), kind: "chat", count: 1, ownerSaid,
            alreadyMade: otherAdLines(draft.creatives, draft.adIndex),
          });
          idea = written.ideas?.[0];
          checkThese = written.checkThese || [];
        }
        if (!idea) { progress?.clear(); return JSON.stringify({ error: "Couldn't write the ad.", suggestion: "Try again in a moment." }); }
        const written = await updateDraft(ctx.supabase, ctx.userId, draft.planId, (creatives) => ({
          creatives: creatives.map((c) => (c?.ad_index === draft.adIndex ? withIdea(c, idea) : c)),
        }));
        await startGeneration(ctx.supabase, ctx.userId, draft.planId, { creatives: written || draft.creatives, only: [draft.adIndex] });
        progress?.finish();
        return JSON.stringify({
          ok: true, building: `Ad ${draft.adIndex + 1}`, argues: idea.argument, on_the_image: idea.on_image_words || null,
          ...(checkThese.length && { check_these: checkThese, check_note: "These were still flagged after a rewrite. Tell the owner plainly which line to look at before it runs." }),
          do_this_next: `Say in one short line that you're building Ad ${draft.adIndex + 1} and what it argues. It fills in on the left by itself, and editing pauses until it lands. Do not describe the picture as done.`,
        });
      } catch (err) {
        progress?.clear();
        return JSON.stringify({ error: err?.message || "build_ad_from_idea_failed" });
      }
    },
  });
}
