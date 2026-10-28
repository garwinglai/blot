/**
 * generate_ad's inputs, its one question, and what it hands back. The chat passes what the owner
 * said; the ad itself is written by the one writer (makeChatAds).
 */
import { z } from "zod";
import { AD_IMAGE_ASPECTS } from "@/lib/ads/creative/aspectRatio";
import { MAX_CHAT_ADS } from "@/lib/ads/creative/v2/ideaSchema";

export const GENERATE_AD_INPUT = {
  product_ids: z.array(z.string()).optional().describe("Catalog product UUIDs (from [ACTIVE PRODUCT], [MENTIONS] or the campaign's product line). Pass these alone for a catalog product: its real photo and details are pulled server-side."),
  product_name: z.string().max(120).optional().describe("The product's name, when the owner named it in prose and you have no id. Resolved against their catalog server-side."),
  product_image_urls: z.array(z.string().url()).optional().describe("ONLY a photo of the product the owner attached this conversation. Never a logo, a competitor ad or a running ad: whatever is here is drawn as the product."),
  screen_image_url: z.string().url().optional().describe("A picture the owner attached that should appear ON a phone, laptop or screen inside the ad, reproduced exactly. Not the product, not a style reference."),
  idea_numbers: z.array(z.number().int().min(1)).optional().describe(
    "The ideas the owner picked from the ones propose_ad_ideas offered, by number ('the second one' is [2], 'all of them' is every number). Each is drawn exactly as offered, unless they changed it (change). Leave off for anything else.",
  ),
  combine: z.boolean().optional().describe(
    "True when they want the picked ideas mixed into ONE ad ('combine 1 and 3', 'the first with the third's picture'). Put what to take from each in change when they said. Leave off to make one ad per idea.",
  ),
  change: z.string().max(400).optional().describe(
    "When they picked an idea AND changed it ('the third one, but early morning with coffee'), what they changed, in their words. The idea is rewritten with it. Leave off for a plain pick.",
  ),
  owner_said: z.string().max(600).optional().describe(
    "What the OWNER said about this ad, quoted: their request ('make an ad about how fast it ships') or their reply to your one question ('just make it'). REQUIRED. Quote them, never write it yourself.",
  ),
  picture: z.string().max(600).optional().describe(
    "The picture the owner described, in their own words ('a split screen, left side says...'), or the version of their idea you shaped with them and they agreed to, with any agreed line for the image in quotes. Never a picture of your own they did not agree to: the writer makes the picture.",
  ),
  results_say: z.string().max(300).optional().describe(
    "On a live campaign only: what the results say this new ad should try, in one or two plain sentences ('the two price ads are tiring; nothing has tested the buyer's morning'). Leave it off in plain chat.",
  ),
  count: z.number().int().min(1).max(MAX_CHAT_ADS).optional().describe(`How many ads, when the owner asked for more than one (at most ${MAX_CHAT_ADS}). They are written together as different bets, in ONE call. Default 1.`),
  aspect_ratio: z.enum(AD_IMAGE_ASPECTS).optional().describe("'4:5' portrait (the default, more of the feed) or '1:1' square when they ask for square."),
};

export const ASK_FIRST =
  "Don't make it yet. Outside a campaign, call propose_ad_ideas to offer a few angles to pick from. "
  + "On a live campaign, say in one line what you would test and why the results point there, then ask ONE short question: an idea or picture in mind, or should you pick? "
  + "Then call this again with their reply quoted in owner_said. 'You pick' is a full answer. "
  + "If their request already says what the ad should argue or show, skip the question and quote the request. "
  + "Never ask them for a photo of the product: it is on file.";

const SAY =
  "Each picture shows on its own card. Under it, say in one line what the ad argues, then give its copy exactly as written here "
  + "(primary text, headline, description, button) as a short list. Never rewrite it. On a live campaign these are the words "
  + "propose_creative gets once the owner says to push it.";
// ⚠️ OUTSIDE A CAMPAIGN THE ADS ARE IMAGES (owner call 2026-10-02): no copy was written, so none is shown.
const SAY_IMAGE = "Each picture shows on its own card. Under it, say in one line what the ad argues. There is no copy: the owner asked for the image, so never write a headline, primary text or button for it.";

/**
 * ⚠️ THE REPLY ONLY RAISES WHAT THE CHECKS RAISED (dogfood 2026-10-26). The reply never sees the
 * facts, so it guessed: it called a customer quote the owner had saved "invented, a placeholder",
 * said an ad claimed "6 to 8 weeks" when it did not, and told them to check prices read off their
 * own site. Every line was already held to their facts before drawing (writeAdIdeas' judge).
 */
const CHECKED = "Every claim, number and quote on these was checked against the business's saved facts before drawing, "
  + "and a customer quote was held to the words on file. Raise only what check_these or still_off lists. "
  + "When neither is here, say nothing about checking: never call a quote invented, never ask them to confirm a price, offer, trial or number, and never suggest a line is worth double-checking on your own.";

/**
 * ⚠️ THE CHAT NEVER SEES THE QUOTES, THE WRITER DOES (dogfood 2026-10-26). Asked for "an ad using a
 * customer quote", Blot told Harbor "I don't have a real quote from one of your customers" and made
 * none, with one on file: the chat cannot read business_facts and guessed. So the ad tools say
 * where the quotes live, and their result says how many there are. Pure.
 */
export const QUOTES_LIVE_WITH_THE_WRITER = " Blot's ad writer holds the business's saved facts and its customers' real quotes, which you never see: "
  + "an ad using a quote or review always goes to this tool, and you never decline one or ask for a quote yourself. The result says if none are on file.";

export function quotesOnFile(count) {
  return count > 0
    ? { customer_quotes_on_file: count }
    : { customer_quotes_on_file: 0, quotes_note: "No customer quote is on file, so no ad quotes a customer. If they asked for one, say so in one line and ask them to paste a real one word for word, or offer another angle for that ad." };
}

/** The tool result: the images for the cards, and each ad's copy for the reply. Pure. */
export function chatAdResult({ ads, checkThese = [], askAfter = null, quotes = null }) {
  const drawn = ads.filter((a) => a.entry);
  const hasCopy = ads.some((a) => a.ad?.headline || a.ad?.primary_text);
  if (!drawn.length) return { error: "Couldn't draw that ad.", suggestion: ads[0]?.error || "Try again in a moment." };
  // A measured fault the drawing ran out of time to fix (reference trial 2026-10-03).
  const stillOff = ads.flatMap((a, i) => (a.entry && a.stillOff?.length ? [`Ad ${i + 1}: ${a.stillOff.join("; ")}`] : []));
  return {
    generated_images: drawn.map((a) => a.entry),
    ads: ads.map((a) => (a.entry
      ? { image_id: a.entry.id, argues: a.idea.argument, on_the_image: a.ad.hook || null, ...(hasCopy && { primary_text: a.ad.primary_text, headline: a.ad.headline, description: a.ad.description, button: a.ad.cta || null }) }
      : { argues: a.idea.argument, failed: a.error })),
    ...(checkThese.length && { check_these: checkThese, check_note: "These were still flagged after a rewrite. Tell the owner plainly which line to look at before it runs." }),
    ...(stillOff.length && { still_off: stillOff, still_off_note: "These pictures still have this after their redraws. Tell the owner in one short plain line what looks off and on which ad, and offer to redraw it." }),
    // The rule rides at the head of `say`, the line the reply follows (a separate `checked` key was
    // read past: Blot still told the owner to check "Free for 7 days", true on their own site).
    ...(quotes !== null && quotesOnFile(quotes)),
    say: `${CHECKED} ${hasCopy ? SAY : SAY_IMAGE}`,
    ...(askAfter && { then: askAfter }),
  };
}
