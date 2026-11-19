/**
 * Reads each ad's words and picture prompt against the business's facts, before anything is drawn
 * (writeAdIdeas, on every path). A judgment, not a list of patterns.
 *
 * ⚠️ THE BRIEF ALONE DID NOT HOLD THE TRUTH (rounds 1-3, 2026-10-10). Told every claim comes from the
 * facts, the writer still set "VEGAN" on a variety pack with a whey nougat bar, one customer's
 * "2.5x ROAS in 2 months" as a promise, and a paraphrase credited to "real customer". Checking the
 * words before the picture means a false ad never costs an image.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { renderClientBlock } from "@/lib/ads/campaignFlow/prompt/renderClientBlock";

/**
 * ⚠️ EACH CLAIM ENDS IN ITS VERDICT (owner dogfood 2026-11-18). Problems were bare strings, and the
 * judge wrote claims it had cleared into the list too: "14-day trial ... the owner has stated it in
 * this chat and it is theirs to claim. No problem." Every string counted as a fault, so the ad was
 * rewritten to the 7 days on file. The reason comes first and `untrue` last, so the verdict follows
 * from it, and only an untrue claim is a problem.
 */
const verdictSchema = z.object({
  ads: z.array(z.object({
    n: z.number().describe("The ad's number."),
    problems: z.array(z.object({
      claim: z.string().describe("The claim, quoted."),
      why: z.string().describe("What [THE CLIENT] or the owner's words say about it."),
      untrue: z.boolean().describe("True when a customer who checked would catch it as untrue; false when it is supported."),
    })).describe("Each claim you would flag as untrue. Empty when there are none."),
  })),
});

/** The ads with an untrue claim, each problem as one line. Pure. */
export function untrueOnly(ads = []) {
  return ads
    .map((a) => ({ n: a.n, problems: (a.problems || []).filter((p) => p?.untrue === true).map((p) => `"${p.claim}": ${p.why}`) }))
    .filter((a) => a.problems.length);
}

/**
 * ⚠️ THE BAR IS "A CUSTOMER WOULD CATCH IT", STATED (speed audit 2026-10-11). Without it the judge
 * flagged 5-6 of every 6 ads, missing fine print and lines it called "minor" itself, and each flag
 * sent a true ad back to be rewritten. With it, on 18 seeded ads: the same 10 of 11 false claims
 * caught, false alarms 5 of 7 down to 2. A notes field before `problems` was tried and made it
 * lenient (8-9 of 11), so it is not there.
 */
export function judgePrompt({ ads, research, ownerSaid = null }) {
  const line = (label, v) => (v ? `${label}: "${v}"` : null);
  const listed = ads.map((a, i) => [`Ad ${i + 1}`, line("On the image", a.on_image), line("Headline", a.headline), line("Primary text", a.primary_text), `Picture: ${[a.image_prompt, a.photo, a.layout].filter(Boolean).join(" / ")}`].filter(Boolean).join("\n")).join("\n\n");
  const said = String(ownerSaid || "").trim();
  return [
    renderClientBlock(research.sections),
    // ⚠️ WHAT THE OWNER SAID IS THEIRS TO CLAIM (dogfood 2026-10-26): "Halloween ads, turn around in
    // 1 day" was judged untrue against the saved 7-day delivery and rewritten to "7 days".
    said ? `WHAT THE OWNER SAID IN THIS CHAT, in their words. A claim they made here is theirs to make, so it is supported:\n"${said}"` : null,
    listed,
    "You check these ads before they run, for the owner, who has to stand behind every word. Read each ad's words and the writing its picture prompt asks for, and list every claim [THE CLIENT] does not support as written. That covers a fact moved to a product it is not about, a number or word whose meaning changed, one customer's result stated as what anyone gets, words set as a customer's quote that are not their words, and anything with nothing behind it (a count, a time, a price, \"thousands\"). Scenes, people, feelings and plain selling are the writer's to invent and are fine. The bar for a problem: a customer who checked would catch the owner saying something untrue. An offer without its fine print, a quote cut short with its words intact, and a claim you would call minor or roughly supported all pass, so leave them out.",
  ].filter(Boolean).join("\n\n");
}

/** @returns {Promise<Array<{ n: number, problems: string[] }>>} the ads with problems, [] when all are true or the judge could not run */
export async function judgeClaims({ ads, research, ownerSaid = null, meter = null }) {
  try {
    const { object } = await generateObjectWithFallback("analysis", {
      native: true,
      schema: verdictSchema,
      messages: [{ role: "user", content: judgePrompt({ ads, research, ownerSaid }) }],
      maxOutputTokens: 8000,
      // ⚠️ SONNET 5.5, NOT OPUS 4.8 (speed audit 2026-10-11): on 12 seeded ads across three
      // businesses both caught all 8 false claims, and Sonnet 5.5 also caught "Made from wool. Not
      // plastic." (the laces are recycled polyester), in 4s instead of 9-12s.
      providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "medium" } },
      ...(meter ? { meter } : { unmetered: "simple ad truth judge" }),
    }, "claude-sonnet-5");
    return untrueOnly(object.ads);
  } catch (err) {
    console.warn("[judgeClaims] judge failed, ads go on unjudged:", err?.message || err);
    return [];
  }
}
