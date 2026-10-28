/**
 * propose_ad_ideas: in a chat that is not building a campaign, Blot offers a few different ad
 * angles from what it knows about the business, and the owner picks, talks, or says "you pick".
 *
 * ⚠️ FREE CREATION (owner call 2026-10-02). Variety and Blot's own creativity, nothing about what
 * was tested. The ideas are written whole by the one writer (kind "ideas") and saved, so a tap
 * draws exactly the ad that was shown (generate_ad idea_numbers).
 *
 * ⚠️ ON A CAMPAIGN DRAFT THE IDEAS ARE FOR ONE OF ITS ADS (migration item 3, 2026-10-02): an ad added
 * from the Ads page or in chat. The writer sees the campaign's other ads, so each idea is a new bet,
 * and a pick builds into that ad (build_ad_from_idea), with the page's loading state.
 *
 * ⚠️ THE LIST IS PRINTED IN CODE, UNDER BLOT'S LINE (runBlot appends context.adIdeasDocument). A
 * model retelling its own list renumbers one or drops another, and the buttons answer by number.
 */
import { tool } from "ai";
import { z } from "zod";
import { saveChatAdIdeas, renderAdIdeasDocument } from "@/lib/ads/creative/v2/chatAdIdeas";
import { resolveAdProduct, productNotResolved } from "./resolveAdProduct";
import { writeChatIdeas } from "./makeChatAds";
import { startImageProgress } from "./imageProgress";
import { loadDraftAdScope, NO_OPEN_AD } from "../creativePhase/tools/draftAdScope";
import { planProduct } from "../creativePhase/generation/writeOpenBoxes";
import { otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { loadCustomerQuotes } from "@/services/brand/businessFacts";
import { QUOTES_LIVE_WITH_THE_WRITER, quotesOnFile } from "./generateAdSchema";

export const AD_IDEAS_TO_OFFER = 3;

/**
 * ⚠️ BLOT TALKS ABOUT THE IDEAS, CODE PRINTS THEM (owner call 2026-10-26). It used to get only
 * "1. argument" and one sentence to say, so every set read the same. It now gets why each idea
 * exists and gives its own read, while the list (and its numbers) stays in code.
 */
export const TALK_ABOUT_THEM = "The ideas print under your message with their numbers and a closing question. Above them, talk to the owner the way "
  + "their creative strategist would, in 2 or 3 short plain sentences: who these are for, which one you would make first and why, "
  + "and which is the riskier bet. Use the reasons in `ideas` and call them by number. Never list them, retell them one by one, "
  + "or renumber them, and end without a question of your own.";

/** Each idea as the chat talks about it: its number, and why it exists. Pure. */
export const ideasForTheChat = (ideas) => ideas.map((idea, i) => ({
  n: i + 1, argues: idea.argument, for: idea.who, why: idea.why, stops_the_scroll: idea.why_it_stops, they_know: idea.awareness,
}));

export function createProposeAdIdeasTool(context) {
  return tool({
    description:
      "Offer a few different ad ideas (angles) for the owner to pick from, written from what you know about the business. "
      + "Use it when they ask for an ad or ad images outside a campaign, unless they already said exactly what they want "
      + "or said 'you pick' (then call generate_ad). On a campaign draft, use it only when they want ideas to pick from for an ad not built yet "
      + "(first ask_redraw_options asks what they want for it): the ideas are for that ad and a pick builds into it. Also call it again "
      + "when they want different ideas, passing what they said. "
      + "The ideas print under your message: you talk about them (the result says how), and never list them yourself."
      + QUOTES_LIVE_WITH_THE_WRITER,
    inputSchema: z.object({
      product_ids: z.array(z.string()).optional().describe("Catalog product UUIDs, when the ads are for a catalog product."),
      product_name: z.string().max(120).optional().describe("The product's name, when they named it in prose and you have no id."),
      product_image_urls: z.array(z.string().url()).optional().describe("ONLY a photo of the product the owner attached this conversation."),
      owner_asked: z.string().max(600).nullable().describe("What the owner said about the ads they want, in their words. Null when they said nothing about it."),
      ad_index: z.number().int().min(0).optional().describe("On a campaign draft: the ad the ideas are for (0-based). Defaults to the open ad, else the first not yet built."),
    }),
    execute: async ({ product_ids, product_name, product_image_urls, owner_asked, ad_index }) => {
      const draft = await loadDraftAdScope(context, { adIndex: ad_index });
      if (draft?.error) return JSON.stringify({ error: draft.error });
      if (draft && draft.adIndex == null) return NO_OPEN_AD;
      // Resolved before the spinner: no product is a question (resolveAdProduct), not a failure.
      const product = draft ? { ok: true, ...planProduct(draft.plan) } : await resolveAdProduct(context, { productImageUrls: product_image_urls, productIds: product_ids, productName: product_name })
        .catch((err) => ({ ok: false, error: "Couldn't look up the product.", suggestion: err?.message || "Try again in a moment." }));
      if (!product.ok) return JSON.stringify(productNotResolved(product));
      const progress = startImageProgress(context, ["Thinking up ideas"]);
      try {
        const quotesLoad = loadCustomerQuotes(context.supabase, { userId: context.userId }).then((q) => q.length).catch(() => null);
        const { ideas, checkThese = [] } = await writeChatIdeas(context, {
          product, kind: "ideas", ownerSaid: owner_asked, count: AD_IDEAS_TO_OFFER,
          // Outside a campaign the owner wants pictures, so the ideas carry no copy.
          copy: Boolean(draft || context.activeCampaignId),
          ...(draft && { alreadyMade: otherAdLines(draft.creatives, draft.adIndex) }),
        });
        await saveChatAdIdeas(context, { productId: product.productId, planId: draft?.planId || null, adIndex: draft?.adIndex ?? null, ideas });
        const adNumber = draft ? draft.adIndex + 1 : null;
        context.adIdeasDocument = renderAdIdeasDocument(ideas, { adNumber });
        progress.finish();
        return JSON.stringify({
          ideas: ideasForTheChat(ideas),
          ...(adNumber && { for_ad: `Ad ${adNumber}` }),
          ...(await quotesLoad.then((n) => (n === null ? {} : quotesOnFile(n)))),
          ...(checkThese.length && { check_these: checkThese, check_note: "These were still flagged after a rewrite. Tell the owner plainly which line to look at before it runs." }),
          do_this_next: TALK_ABOUT_THEM
            // Live test 2026-10-02: Blot called free ideas "angles worth testing".
            + (draft ? " " : " They are ads to make, not tests, so never call them tests. ")
            + (draft
              ? `They answer in their own words. A pick ('the second one') is build_ad_from_idea with idea_number (it builds Ad ${adNumber} in the editor), plus owner_said when they change it ('2 but warmer'). Mixing two ('1 and 3 together') is build_ad_from_idea with the first number and owner_said saying what to take from the other. 'You pick' is build_ad_from_idea without idea_number. Talking it over or wanting other directions is a reply, or propose_ad_ideas again with what they said.`
              : "They answer in their own words. A pick ('the second one', 'make 1 and 3') is generate_ad with idea_numbers, plus change when they change it ('2 but warmer'). Mixing them into ONE ad ('combine 1 and 3') is generate_ad with idea_numbers and combine: true. 'You pick' is generate_ad without idea_numbers. Talking it over or wanting other directions is a reply, or propose_ad_ideas again with what they said."),
        });
      } catch (err) {
        progress.clear();
        return JSON.stringify({ error: "Couldn't come up with ideas.", suggestion: err?.message || "Try again in a moment." });
      }
    },
  });
}
