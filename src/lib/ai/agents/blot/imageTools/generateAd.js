/**
 * generate_ad tool — create an advertising image that places one or more
 * products into a generated scene (e.g. "make a Christmas ad for this pet bed",
 * "put both of these together in a cozy cabin").
 *
 * Image-to-image: the product image(s) are the locked references (nano-banana
 * keeps each product unchanged and builds the scene around them). When the LLM
 * has catalog product_ids, we ground the instruction on the products' real
 * titles + descriptions (NOT baked-in examples — see buildAdInstruction).
 *
 * Use this for ads built AROUND a product in a DESCRIBED scene. For placing a
 * product into a scene the user PROVIDED as a background image, use
 * compose_images. For modifying an existing image, use edit_image.
 */

import { tool } from "ai";
import { z } from "zod";
import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { generateAdImage } from "./generateAdImage";
import { clearImageProgress } from "./imageProgress";
import { readChatDrafts, pendingChatDrafts } from "@/lib/ads/creative/chatPromptDrafts";

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Create an advertising image for a product. ASK THE OWNER FIRST — this tool " +
      "refuses to run until you pass owner_said, a quote of their reply about how " +
      "they want the ad made. Use when the user wants an ad or marketing image built " +
      "around a product (or several products together), e.g. 'make a Christmas " +
      "ad for this' or 'put both of these in a cozy cabin'. Pass the product " +
      "image URLs (attached images, or @-mentioned products' images) and the " +
      "user's scene request. Pass product_ids (aligned with the image URLs) " +
      "when products were @-mentioned so the scene fits the real products. " +
      "Give it the ANGLE the ad argues and the words that go ON the image — the same two things " +
      "the campaign build decides for every ad. Without them this produces a nice photograph of " +
      "the product rather than an ad. For placing a " +
      "product into a background image the user provided, use compose_images. " +
      "For editing an existing image, use edit_image. This is the right tool for a " +
      "refresh creative too — generate here, then once the owner okays it, call " +
      "propose_creative with this image's id to add it to the live ad set.",
    inputSchema: z.object({
      product_image_urls: z.array(z.string().url()).optional().describe(
        "URLs of the product images to build the ad around — ONLY for images the owner " +
        "attached or shared this conversation. For a product in their catalog, pass " +
        "product_ids instead and leave this off; the real catalog photo is resolved " +
        "server-side. NEVER pass a brand logo, a competitor ad, or an existing ad's " +
        "creative here: whatever is in this list is treated as the product itself and " +
        "gets rendered as the product.",
      ),
      angle: z
        .object({
          label: z.string().max(80).describe("What this ad argues, in a few words."),
          hook: z.string().max(160).optional().describe("The one line the ad leads with."),
          buyer_reason: z.string().max(200).optional().describe(
            "The real reason THIS buyer acts. Grounded in the product, its reviews, or the brand — never invented.",
          ),
          awareness: z.enum(AWARENESS_STAGES).optional().describe(
            "What the reader already knows. Decides what the picture has to do before it can sell: "
            + "someone who doesn't know the problem exists cannot be closed by a price.",
          ),
        })
        .describe(
          "The argument this ad makes. Work it out from the product and what the user asked for. "
          + "This is what the picture has to dramatize, and it is the difference between an ad and "
          + "a product photo.",
        ),
      scene: z.string().optional().describe(
        "ONLY the user's OWN art direction, in their words, when they actually specified something "
        + "('on a marble counter at sunset', 'outdoors in the snow'). It is treated as a LOCK — "
        + "everything named in it must appear exactly as described. Leave it EMPTY when they just "
        + "asked for an ad: your own idea of a nice scene put here becomes an unbreakable spec and "
        + "stops the art director designing anything.",
      ),
      product_ids: z.array(z.string()).optional().describe(
        "Catalog product UUIDs (from the [ACTIVE PRODUCT] / [MENTIONS] block or the " +
        "campaign context's product line). Pass these ALONE for a catalog product — " +
        "the product's real photo and details are pulled server-side. Align by position " +
        "with product_image_urls only when you're also passing attached images.",
      ),
      overlay_text: z.string().max(48).optional().describe(
        "The short line of text to render ON the image (e.g. '50% OFF', 'Never scrub again', "
        + "'$200 a year'). Write one for essentially EVERY ad: a feed gives under a second and the "
        + "caption gets truncated, so a wordless image says nothing. What varies between ads is the "
        + "KIND of line, not whether it exists. Omit only when you have a real reason this ad is "
        + "stronger silent.",
      ),
      callouts: z.array(z.string().min(2).max(24)).max(2).optional().describe(
        "Up to 2 very short benefit labels to sit beside the product ('MACHINE WASHABLE'). Each "
        + "must be a concrete, verifiable attribute you can point at from the product or a real "
        + "review — never a claim you cannot source, never a repeat of overlay_text.",
      ),
      cta: z.string().max(22).optional().describe(
        "Optional button label ('SHOP NOW', 'GET 25% OFF') — 2-4 words, imperative. Only when the "
        + "ad carries on-image text at all, and only for a promise the landing page actually keeps.",
      ),
      offer: z.string().max(120).optional().describe(
        // ⚠️ THIS RULE USED TO PRINT THE OVER-PROMISE IT BANNED, and its twin in
        // propose_ad_scenes did the same. Dogfooded 2026-08-17 on the campaign path:
        // the guarantee ad came back rendering that exact banned phrase at display
        // size. Same lesson as the palette and craft lines — a named prohibition
        // summons the thing — so both now state the positive shape instead. Keep
        // them worded alike: an owner who asks for an ad in chat and an owner who
        // builds a campaign are owed the same honesty.
        "A real, live offer or discount, when there is one. Never invent one, and never "
        + "enlarge one. The words on the image promise exactly what the offer promises and no "
        + "more, which means naming the THING that comes back (the subscription fee, the first "
        + "month) and the CONDITION that returns it — a shortened guarantee is where a promise "
        + "quietly grows, and the person who clicks it is owed exactly what it says. If the "
        + "honest version needs more words than fit, put the smaller true version on the image "
        + "and let the headline or primary text carry the full terms.",
      ),
      avoid: z.array(z.string().max(160)).max(4).optional().describe(
        "One short line per creative this ad must NOT resemble — the ones already running or "
        + "already tested, described as SHOTS ('product on white, headline in a top bar', "
        + "'before/after split in a kitchen'). Fill this on a refresh: you can see the live ads "
        + "with view_running_creative and the full history in the creative ledger, and without it "
        + "the art director designs blind and can hand back a variation of the ad you are "
        + "replacing. Describe the picture, not the angle.",
      ),
      owner_said: z.string().max(300).optional().describe(
        "What the OWNER actually said, quoted, about how this ad should be made — their reply "
        + "to the creative question ('no I don't have anything', 'use this reference', 'just "
        + "make it', 'test the time-saving angle'). REQUIRED before any generation. Quote them; "
        + "do not summarise and do not write it yourself. If you have not asked yet, leave this "
        + "off and ask first — generating before asking produces an ad they never had a say in.",
      ),
      product_name: z.string().max(120).optional().describe(
        "The product's NAME, when the user named it in prose and you have no id for it "
        + "(\"make a refresh ad for the Ellie Pad\"). It is resolved against their catalog "
        + "server-side. Use this instead of asking them to type @ — they already told you "
        + "which product it is, and asking again for a chip is asking them to do a lookup "
        + "you can do. Pass product_ids instead whenever you actually have the id.",
      ),
      changes: z.string().max(400).optional().describe(
        "What the user asked to CHANGE about a picture you already showed them, in their "
        + "words (\"make the headline bigger\", \"lose the laptop\"). Pass this instead of a "
        + "draft_id when they want it different — it writes a new draft to show them. While a "
        + "draft is pending, a call with neither draft_id nor changes just hands that same "
        + "draft back, so this is how you actually revise one.",
      ),
      for_another_brand: z.boolean().optional().describe(
        "TRUE when this ad is NOT for the account's own brand — the owner is making it for "
        + "someone else, or working from a product that isn't theirs (\"this isn't my brand\", "
        + "\"I'm helping a friend with these\", \"don't use my brandkit\"). It withholds their "
        + "name, logo, palette and industry from the image entirely, so nothing about their "
        + "business steers a picture of somebody else's product. Take it from what they SAID; "
        + "never assume it, and leave it off for their own ads. Pass it alongside draft_id on "
        + "the approval turn only if you never passed it while drafting.",
      ),
      draft_id: z.string().max(32).optional().describe(
        "The id of a prompt this conversation ALREADY showed the user, from a previous "
        + "generate_ad call. Pass it whenever their last message MEANS yes to that picture, "
        + "in any words — it renders the exact text they read. Pass nothing else "
        + "alongside it. Never invent an id, and never pass one for a picture they have not "
        + "seen. To change something, call with no draft_id and describe the change instead.",
      ),
    }),
    execute: async ({ product_image_urls, product_ids, angle, scene, overlay_text, callouts, cta, offer, avoid, owner_said, draft_id, changes, product_name, for_another_brand }) => {
      try {
        // ⚠️⚠️ A PENDING DRAFT ANSWERS BOTH GATES BELOW — so they must be able to see it.
        //
        // generateAdImage hands a pending draft straight back with its id and tells the
        // model what to call next. That recovery is the whole point of the re-draft
        // guard, and it sits AFTER these two gates, both of which key on `!draft_id`
        // alone. So the one mistake the guard exists to absorb — a model that forgets
        // to pass the id — was the one mistake that could never reach it.
        //
        // Dogfooded 2026-08-13 on a productless SaaS account: "Generate an ad for Blot"
        // → drafted and described → "Generate it." → described AGAIN → "Yes, go ahead."
        // → "I don't have a product photo to anchor the ad to." Three approvals, no
        // picture, and a final refusal asking for a photo the account will never have.
        // The draft it kept re-describing had already resolved the product; the model
        // just never got told the id, because the error it got back was about something
        // else entirely.
        //
        // Both gates are satisfied the moment a draft exists: the product was resolved
        // when it was written, and the creative question was asked and answered — that
        // is WHY there is a draft. So a pending draft counts as a draft_id here, and the
        // call falls through to the handback that knows what to do with it.
        const hasPendingDraft = Boolean(
          context?.conversationId
          && pendingChatDrafts(readChatDrafts(context.conversation)).length,
        );

        // Both inputs are optional so a catalog product can be named by id alone —
        // but one of them has to say WHAT the ad is of.
        // ⚠️ A draft_id call carries no product args ON PURPOSE — the approval turn is
        // told to pass the id and nothing else, and the draft remembers its own product.
        // This check ran first and rejected exactly that call, so "go" came back as
        // "which product is this?" and the picture could never be made. Dogfooded on the
        // analysis refresh path, 2026-08-11.
        if (!draft_id && !hasPendingDraft
          && !product_image_urls?.length && !product_ids?.length && !product_name?.trim()) {
          return JSON.stringify({
            error: "I need to know what the ad is of.",
            suggestion: "Pass the catalog product's id, or an image the owner attached.",
          });
        }

        // THE GATE. The creative question lived in the prompt and was skipped
        // every time in dogfooding: this tool is directly callable, so generating
        // is the shorter path and the model took it. "Generate an ad for X" went
        // straight to an image with no angle conversation and no chance for the
        // owner to hand over a reference they already had.
        //
        // Asking for a VERBATIM QUOTE rather than a boolean or an enum is the
        // point. A checkbox gets ticked; a quote has to come from a real reply,
        // and a fabricated one is visible to the owner reading it back.
        // A draft_id IS the answer to the creative question: the owner has already been
        // asked, already read the shot, and just said go. Re-asking here would make
        // approval the one reply that sends them back to the start.
        if (!draft_id && !hasPendingDraft && (!owner_said || !owner_said.trim())) {
          return JSON.stringify({
            error: "needs_owner_input",
            do_this_next:
              "Don't generate yet — ask first, in ONE short message, then call this again with "
              + "their reply quoted in owner_said. Ask: do they have a reference image or an ad "
              + "they want this built from — and SHOW them how, on its own line with the key in "
              + "backticks so it renders as a tappable chip: **Type `#` to pick a reference from "
              + "your assets, or drop an image into the chat.** Then: is there a specific angle they want to test, are "
              + "there specific words (a promo, a price, a guarantee) that must appear, or do "
              + "they want you to make the call? Recommend your angle in the same breath so "
              + "they have something to react to — never send a bare question and wait. "
              + "'Just make it' is a perfectly good answer; take it and go.",
          });
        }
        const gen = await generateAdImage(context, {
          productImageUrls: product_image_urls,
          productIds: product_ids,
          angle,
          scene,
          overlayText: overlay_text,
          callouts,
          cta,
          offer,
          avoid,
          draftId: draft_id || null,
          changes: changes || null,
          productName: product_name || null,
          forAnotherBrand: for_another_brand === true,
        });
        if (!gen.ok) return JSON.stringify({ error: gen.error, suggestion: gen.suggestion });
        // FIRST CALL: a prompt to read, not a picture. There is no entry to return and
        // no card to emit — returning `generated_images: [undefined]` here would render
        // an empty image tile, which reads as a failed generation.
        if (gen.awaiting) {
          return JSON.stringify({
            awaiting: gen.awaiting,
            draft_id: gen.draft_id,
            one_line: gen.one_line,
            ...(gen.already_drafted ? { already_drafted: true } : {}),
            say_to_user: gen.say_to_user,
          });
        }
        return JSON.stringify({ generated_images: [gen.entry] });
      } catch (err) {
        clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't generate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
