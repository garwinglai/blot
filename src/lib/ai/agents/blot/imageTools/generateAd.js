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
 *
 * TWO GATES, ONE QUESTION. `owner_said` settles the ANGLE — what the ad argues.
 * `text_owner_said` settles the WORDS — the line set on the image and the button
 * label under it. Both are verbatim quotes rather than booleans, for the reason in
 * generateAdGate.test.js: a checkbox gets ticked to get past a gate, a quote has to
 * come from a real reply. They are deliberately answerable by the SAME reply,
 * because the first gate's script puts the angles and the words in one message.
 *
 * ⚠️ THERE IS NO THIRD GATE, and this is not the place to add one. The chat
 * prompt-approval step was deleted on 2026-09-08 because angle → photo → approve
 * the description read as an interrogation for one picture. The words earn a gate
 * where the scene did not: they are the part of the ad a reader in a feed actually
 * reads, they cost nothing to show, and they change instantly. Read
 * project_image_prompt_approval_gate before touching this.
 */

import { tool } from "ai";
import { z } from "zod";
import { AWARENESS_STAGES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";
import { AD_IMAGE_ASPECTS, DEFAULT_AD_IMAGE_ASPECT } from "@/lib/ads/creative/aspectRatio";
import { generateAdImage } from "./generateAdImage";
import { clearImageProgress, claimBatchRow } from "./imageProgress";

export function createGenerateAdTool(context) {
  return tool({
    description:
      "Create an advertising image for a product. ASK THE OWNER FIRST — this tool " +
      "refuses to run until you pass owner_said, a quote of their reply about how " +
      "they want the ad made, and text_owner_said, a quote of their reply about the " +
      "words that go on the image. Both come out of ONE message: recommend the angle " +
      "and quote the on-image line and button label you would use, then generate on " +
      "whatever they say back. Use when the user wants an ad or marketing image built " +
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
        "gets rendered as the product. To show one of the owner's own pictures ON a phone " +
        "or laptop screen inside the ad, use screen_image_url instead.",
      ),
      /**
       * ⚠️ THE THIRD IMAGE ROLE, and the reason the guard above needed an escape hatch.
       *
       * An owner attaching their own finished creative and saying "put this on a phone" had
       * nowhere to put it. product_image_urls renders it AS the product, which is the wrong
       * answer for a screenshot, and no other input reaches the image model at all — a style
       * reference stops at the art director. So Blot either refused or drew an approximation
       * of the picture instead of the picture.
       *
       * Kept narrow on purpose: this is the OWNER'S artwork going onto a depicted screen. A
       * competitor's ad still has no route in, because reproducing one exactly is the thing
       * that must not happen.
       */
      screen_image_url: z.string().url().optional().describe(
        "URL of a picture the owner attached or shared THIS conversation that should appear " +
        "ON a screen inside the ad — a phone, tablet, laptop or window in the frame shows it, " +
        "reproduced exactly as given. Use it when they ask to put one of their own images " +
        "'on a phone', 'in a mockup', or 'on the screen'. It is NOT the product and NOT a " +
        "style reference. Never pass a competitor's ad or anything the owner did not share.",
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
        + "KIND of line, not whether it exists. Omit it when the owner asked for a wordless "
        + "picture — that is their call and text_owner_said is where they made it — or when you "
        + "have a real reason this ad is stronger silent. Pass the EXACT line you showed them, "
        + "character for character: they approved words, not a description of words.",
      ),
      callouts: z.array(z.string().min(2).max(24)).max(2).optional().describe(
        "Up to 2 very short benefit labels to sit beside the product ('MACHINE WASHABLE'). Each "
        + "must be a concrete, verifiable attribute you can point at from the product or a real "
        + "review — never a claim you cannot source, never a repeat of overlay_text.",
      ),
      // ⚠️ WAS `cta` UNTIL 2026-09-09 AND IT RENDERED A DEAD BUTTON, which Meta's
      // Nonexistent Functionality policy prohibits. Meta draws the real call-to-action
      // beneath the picture from `call_to_action_type`; this fills the same space with a fact.
      // ⚠️ THE EXAMPLES CAME OUT because the model was picking from them. Its twin in
      // planCohortBriefs listed "No credit card required" and an ad shipped saying
      // exactly that for a business that had removed the offer. See that file's header.
      reassurance: z.string().max(28).optional().describe(
        "Optional line of fine print that removes the last objection — 2-5 words, and it must be "
        + "a FACT about THIS business you can point to in the product record, the landing page, "
        + "the offer on this plan, or something the owner typed. If you cannot name where it came "
        + "from, OMIT THIS FIELD. Never invent a trial, guarantee, refund, discount or payment "
        + "condition. Only when the ad carries on-image text at all. Like overlay_text, this is "
        + "shown to the owner before it is rendered — pass the exact words they saw.",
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
      text_owner_said: z.string().max(300).optional().describe(
        "What the OWNER said about the WORDS ON THE IMAGE, quoted — their reply to the line and "
        + "the button label you showed them ('those work', 'make the first one say 50% off', "
        + "'no text, just the product', 'go'). REQUIRED before any generation, like owner_said. "
        + "Show them the exact type you would set, in the SAME message you recommend the angle, "
        + "and quote whatever comes back — one reply answers both. If you have not shown them "
        + "the words yet, leave this off and show them first: the line on the image is the part "
        + "of the ad a reader actually reads, so a picture generated before they have seen it is "
        + "a picture whose loudest element they never had a say in.",
      ),
      product_name: z.string().max(120).optional().describe(
        "The product's NAME, when the user named it in prose and you have no id for it "
        + "(\"make a refresh ad for the Ellie Pad\"). It is resolved against their catalog "
        + "server-side. Use this instead of asking them to type @ — they already told you "
        + "which product it is, and asking again for a chip is asking them to do a lookup "
        + "you can do. Pass product_ids instead whenever you actually have the id.",
      ),
      aspect_ratio: z.enum(AD_IMAGE_ASPECTS).optional().describe(
        "The shape of the frame, and there are only two: '1:1' square (the default) or '4:5' "
        + "portrait, which is taller and gets more of the feed. Pass '4:5' when the owner asks "
        + "for portrait or vertical, or when the shot is a standing person or a tall product. "
        + "Nothing else renders — a still at any other shape gets cropped by Meta on the way "
        + "into the feed, which eats the layout.",
      ),
      batch_total: z.number().int().min(2).max(10).optional().describe(
        "How many ads you are generating in THIS batch, when the owner asked for more than one "
        + "('generate all five'). Pass the SAME number on every call in the batch. It only "
        + "drives the progress list the owner watches: with it they see one row per ad counting "
        + "down, without it each call restarts the same one-line checklist and they cannot tell "
        + "how many are left. Leave it off for a single ad.",
      ),
    }),
    execute: async ({ product_image_urls, product_ids, angle, scene, overlay_text, callouts, reassurance, offer, avoid, owner_said, text_owner_said, product_name, aspect_ratio, batch_total, screen_image_url }) => {
      // Hoisted so the catch can reach it: in a batch, a throw must fail THIS ad's row
      // and leave the others alone. clearImageProgress drops the whole checklist, which
      // for a run of five would erase the four that are still rendering.
      let batchRow = null;
      try {
        // Both inputs are optional so a catalog product can be named by id alone —
        // but one of them has to say WHAT the ad is of.
        // ⚠️ A SCREEN PICTURE ANSWERS THAT QUESTION TOO. It is the owner's own finished
        // artwork, so an ad built around a phone showing it plainly knows what it is of —
        // and the accounts most likely to ask for one (software, service) are exactly the
        // accounts with no catalog product to name, which would have hit this refusal.
        if (!product_image_urls?.length && !product_ids?.length && !product_name?.trim()
          && !screen_image_url) {
          return JSON.stringify({
            error: "I need to know what the ad is of.",
            suggestion: "Pass the catalog product's id, or an image the owner attached.",
          });
        }

        // THE ANGLE GATE. The creative question lived in the prompt and was skipped
        // every time in dogfooding: this tool is directly callable, so generating is
        // the shorter path and the model took it. "Generate an ad for X" went straight
        // to an image the owner never had a say in.
        //
        // Asking for a VERBATIM QUOTE rather than a boolean or an enum is the point.
        // A checkbox gets ticked; a quote has to come from a real reply, and a
        // fabricated one is visible to the owner reading it back.
        //
        // ⚠️ ONE question, ONE turn, then GENERATE. The words gate below is the second
        // thing this message has to settle, NOT a second message — which is why the
        // script here carries both asks. The old prompt-approval step died for going
        // the other way: angle, then a photo it already had, then approve a written
        // description, all before one picture.
        if (!owner_said || !owner_said.trim()) {
          return JSON.stringify({
            error: "needs_owner_input",
            do_this_next:
              "Don't generate yet — ask ONE short message, then call this again with their "
              + "reply quoted in owner_said AND text_owner_said, and GENERATE on that reply. "
              + "Do not ask a second round of questions.\n"
              + "Recommend the angle you would run and why, in one or two lines, so they have "
              + "something to react to rather than a bare question. For each angle you put up, "
              + "quote the exact line you would set ON the image and the button label under it, "
              + "so they are reading the ad rather than a description of one — that type is the "
              + "loudest thing in the picture and the part a reader actually reads. Then, in "
              + "the same message, offer the three things that can change it: a specific angle "
              + "of their own, words of their own instead of yours (a promo, a price, a "
              + "guarantee), or no words at all if they want the picture to carry it alone.\n"
              + "⚠️ NEVER ask them for a photo of the product. Their product image is already "
              + "on file and is used as the base automatically — asking for it tells them you "
              + "cannot see what you are holding. The ONLY image worth mentioning is a "
              + "FINISHED AD or a REFERENCE AD whose look they want matched, and it is a "
              + "one-line nice-to-have, never a question you wait on: put it on its own line "
              + "as **Type `#` to pick a reference ad from your assets, or drop one into the "
              + "chat.** and carry straight on.\n"
              + "'Just make it' is a perfectly good answer; take it and go — it settles the "
              + "words too, and means run the ones you showed them.\n"
              + "If they want more than one ad, that is one call to this tool PER AD, and every "
              + "one of those calls carries batch_total set to how many you are making. It is "
              + "what lets them watch the set come in, ad by ad, instead of one line restarting.",
          });
        }

        /**
         * THE WORDS GATE. The angle decides what the ad argues; this decides what it
         * SAYS, which is the one part of the picture a reader in a feed actually reads.
         * Rendering before the owner has seen that line hands them an ad whose loudest
         * element they never had a say in — and unlike the scene, the words are cheap
         * to show and instant to change.
         *
         * ⚠️ IT IS NOT A SECOND ROUND OF QUESTIONS, and it must never become one. The
         * gate above already scripts showing the line and the button label alongside the
         * angles, so the owner's ONE reply settles both and both quotes come out of it.
         * This fires only when that message went out without the words in it, which is
         * exactly the case where a turn is owed. Two questions for one picture is what
         * got the old prompt-approval step deleted on 2026-09-08; read
         * project_image_prompt_approval_gate before adding a third gate here.
         */
        if (!text_owner_said || !text_owner_said.trim()) {
          return JSON.stringify({
            error: "needs_words_settled",
            do_this_next:
              "You have their angle but not their call on the WORDS. Don't generate yet.\n"
              + "In ONE short message, quote the exact line you would set on the image and the "
              + "button label under it, for each ad you are about to make. Then ask whether to "
              + "run those, use words of their own instead, or leave the picture wordless.\n"
              + "Call this again with their reply quoted in text_owner_said and generate on it. "
              + "Anything that means yes — 'go', 'those work', 'perfect' — is a yes; take it "
              + "and do not ask again. If they want no words, pass text_owner_said and leave "
              + "overlay_text, reassurance and callouts off.\n"
              + "Making more than one? One call PER AD, each carrying batch_total set to how "
              + "many, so they can watch the set come in.",
          });
        }

        /**
         * ⚠️ THE SHAPE IS DECIDED HERE, NOT BY THE PHOTO. Left unset this path passed no
         * ratio at all, so the image model followed whatever the product photo happened to
         * be and chat ads came back at 3:2, 1104x960, anything. Meta then crops a still
         * that isn't square or portrait on its way into the feed, which eats the layout
         * the art director just composed. Square unless the model asks for portrait.
         */
        const aspectRatio = AD_IMAGE_ASPECTS.includes(aspect_ratio)
          ? aspect_ratio
          : DEFAULT_AD_IMAGE_ASPECT;

        // One shared checklist for a run of several ads, claimed BEFORE the slow call so
        // the owner sees all the rows at once rather than one appearing per completion.
        batchRow = claimBatchRow(context, batch_total);
        batchRow?.start();

        const gen = await generateAdImage(context, {
          productImageUrls: product_image_urls,
          productIds: product_ids,
          angle,
          scene,
          overlayText: overlay_text,
          callouts,
          reassurance,
          offer,
          avoid,
          productName: product_name || null,
          aspectRatio,
          inBatch: Boolean(batchRow),
          screenImageUrl: screen_image_url || null,
        });
        if (!gen.ok) {
          batchRow?.fail();
          return JSON.stringify({ error: gen.error, suggestion: gen.suggestion });
        }
        batchRow?.done();
        return JSON.stringify({ generated_images: [gen.entry] });
      } catch (err) {
        if (batchRow) batchRow.fail();
        else clearImageProgress(context);
        return JSON.stringify({
          error: "Couldn't generate that ad.",
          suggestion: err?.message || "Try again in a moment.",
        });
      }
    },
  });
}
