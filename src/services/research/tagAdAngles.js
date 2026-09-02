/**
 * Label every ad in a report with the angle it sells on, how it opens, and the
 * offer it states.
 *
 * ⚠️ THIS IS THE AFTERNOON OF WORK AN AGENCY BILLS FOR. Tagging sixty ads across
 * five rivals by angle is the labour our owner does not have time for — they are
 * time-poor, not skill-poor, and they already know what an angle is. It is also
 * the only step that turns a wall of competitor ads into a decision: what the
 * category has converged on, and what one rival is trying alone.
 *
 * ⚠️ IT LABELS, IT DOES NOT COUNT. The matrix — who runs what, how many, how
 * long — is computed deterministically in lib/ads/research/angleMatrix.js from
 * these labels. A model asked for both would hand back a tally nobody can check
 * against the ads printed underneath it, and this whole feature rests on every
 * number being checkable. Same rule the charts follow.
 *
 * ⚠️ FEW LABELS, REUSED, OR THE MATRIX IS WORTHLESS. Left to itself a model will
 * write "Durability", "Long-lasting", "Built to last" and "Won't wear out" for
 * four ads making one claim, and the matrix then reports four angles with one
 * brand each instead of one angle with four. Reuse is the single most important
 * instruction in the prompt.
 *
 * ⚠️ NON-FATAL. A failed tagging returns the brands untouched: the report is
 * still a real competitive set with real ads, and losing the angles is much
 * cheaper than losing the run.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

/** Copy is truncated hard: an advertorial body can run to 20,000 characters. */
const COPY_CHARS = 300;
const MAX_ADS = 60;

/**
 * The closed vocabulary of things an ad can put on the table.
 *
 * ⚠️ CLOSED ON PURPOSE, AND SMALL. Left open, a model writes "70% off", "big
 * savings" and "sale" for one thing, and a count across rivals becomes three
 * findings of one instead of one finding of three. Same reasoning as the angle
 * labels below, enforced by the schema rather than by asking nicely.
 */
const OFFER_KIND = z.enum([
  "discount", "price", "guarantee", "deadline",
  "free_shipping", "credential", "proof", "bundle",
]);

const TAGS_SCHEMA = z.object({
  tags: z.array(z.object({
    i: z.number().describe("The ad's number, exactly as given in the list"),
    angle: z.string().describe(
      "Two or three words for what this ad SELLS ON. Reuse a label you have "
      + "already used whenever the claim is the same.",
    ),
    hook: z.string().describe(
      "Two or three words for how the ad OPENS. Reuse labels the same way.",
    ),
    offer: z.string().nullable().describe(
      "The deal stated in the copy, in the ad's own terms. Null when it states none.",
    ),
    /**
     * ⚠️ THE TYPE EXISTS SO ABSENCE CAN BE COUNTED. `offer` is the advertiser's
     * own words, which is right for display and useless for arithmetic: "Save Up
     * To 70%" and "30% off" are one KIND of offer and no query can tell. The
     * finding an owner acts on is not what one rival wrote, it is that NOBODY in
     * the category states a guarantee — and a null text field cannot separate
     * "no discount" from "no discount, no price, no guarantee, no deadline".
     *
     * ⚠️ AN ARRAY, BECAUSE ONE AD MAKES SEVERAL. "5.0 rated, fully licensed and
     * insured, book by Friday" is proof, credential and deadline at once.
     */
    offer_kinds: z.array(OFFER_KIND).describe(
      "Every kind of offer this ad's copy actually states. Empty when it states none.",
    ),
  })),
});

function flatten(brands) {
  const rows = [];
  for (const brand of brands || []) {
    for (const ad of brand.ads || []) {
      rows.push({ brand, ad });
      if (rows.length >= MAX_ADS) return rows;
    }
  }
  return rows;
}

function describeAd({ brand, ad }, i) {
  const body = (ad.ad_creative_bodies?.[0] || "").replace(/\s+/g, " ").trim().slice(0, COPY_CHARS);
  const title = (ad.ad_creative_link_titles?.[0] || "").replace(/\s+/g, " ").trim().slice(0, 120);
  return `${i}. [${brand.page_name}] ${title ? `HEADLINE: ${title} | ` : ""}BODY: ${body || "(no copy)"}`;
}

/**
 * @param {Array} brands — report brands whose ads carry copy
 * @param {Object} opts
 * @param {string} [opts.industry]
 * @param {boolean} [opts.unmetered=false]
 * @returns {Promise<Array>} the same brands, with angle/hook/offer on each ad
 */
export async function tagAdAngles(brands, { industry = null, unmetered = false } = {}) {
  const rows = flatten(brands);
  if (rows.length < 2) return brands;

  let tags = [];
  try {
    /**
     * ⚠️ NAMED, BECAUSE THE `fast` CHAIN LEADS WITH A REASONING MODEL AND THIS IS
     * NOT A REASONING JOB. Labelling sixty ads with an angle, a hook and an offer
     * is transcription with a controlled vocabulary. o4-mini spends billed output
     * tokens thinking about it and returns the same labels; flash-lite is roughly
     * a quarter of the price per token, does not reason, and answers faster. The
     * chain still backs it up if it fails.
     */
    const { object } = await generateObjectWithFallback("fast", {
      schema: TAGS_SCHEMA,
      ...(unmetered ? { unmetered: true } : {}),
      prompt: `Below are real Meta ads from competing ${industry || "businesses"}.

Label each one with three things.

ANGLE — what the ad sells ON. The pain, desire or objection it leans on, not the
product and not the format. "Durability", "Price", "Speed", "Social proof",
"Ease of use", "Health claim", "Status", "Guarantee", "Time saved".

HOOK — how the ad OPENS. "Customer testimonial", "Founder to camera",
"Before and after", "Problem callout", "Direct offer", "Question", "Demo",
"Listicle", "Bold claim".

OFFER — the deal the copy actually states, in the ad's own words. "30% off",
"Free shipping over $50", "60 day guarantee", "Buy one get one". Null when the
copy states no deal. Never infer one that is not written down.

OFFER_KINDS — the same thing typed, so it can be counted across rivals. Every
kind the copy states, and an empty list when it states none:
  discount       a percentage or amount off, a sale, buy-one-get-one
  price          an actual price appears in the copy
  guarantee      money back, warranty, a satisfaction promise
  deadline       book by, ends soon, spots filling, limited run
  free_shipping
  credential     licensed, insured, certified, bonded, veteran owned
  proof          a rating, a review count, "#1", customers served
  bundle         a package or kit, more for the same money

⚠️ ONLY WHAT IS WRITTEN DOWN. "Atlanta's Best" is a boast, not proof — proof is a
number somebody else assigned them. "Quality guaranteed" as a slogan is not a
guarantee; "60 day money back" is. An empty list is the correct and common
answer, and it is the one this whole field exists to record.

THE MOST IMPORTANT RULE: use as FEW distinct angle names and hook names as you
can. These labels get counted across brands to find what the category has
converged on, so four ads making the same claim MUST get the same label. If you
write "Durability" for one ad and "Long-lasting" for another making the same
point, the count is wrong and the finding is lost. Reuse relentlessly. Aim for
under eight distinct angles across the whole list.

Return one entry per ad, using the number given.

${rows.map(describeAd).join("\n")}`,
    }, "gemini-3.1-flash-lite");
    tags = Array.isArray(object?.tags) ? object.tags : [];
  } catch (err) {
    console.warn("[angles] tagging failed:", err.message);
    return brands;
  }

  const byIndex = new Map(tags.map((t) => [Number(t.i), t]));
  // Rebuilt by position rather than mutated: the ads are about to be written to
  // a row, and the caller's copy should not change under it.
  let n = 0;
  return (brands || []).map((brand) => ({
    ...brand,
    ads: (brand.ads || []).map((ad) => {
      const t = byIndex.get(n);
      n += 1;
      if (!t) return ad;
      return {
        ...ad,
        angle: typeof t.angle === "string" ? t.angle.trim() : null,
        hook: typeof t.hook === "string" ? t.hook.trim() : null,
        offer: typeof t.offer === "string" && t.offer.trim() ? t.offer.trim() : null,
        // Deduped: a model listing "proof" twice for one ad would double every
        // count it appears in.
        offer_kinds: [...new Set(Array.isArray(t.offer_kinds) ? t.offer_kinds : [])],
      };
    }),
  }));
}
