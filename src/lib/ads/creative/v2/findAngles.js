/**
 * The angles a set of ads tests, found from the buyer BEFORE the writer reads the business's facts.
 *
 * ⚠️ THE FACTS WERE THE MENU (angle-source eval 2026-10-26). With Business Context in the same
 * prompt, the writer's angles were its lines said back: a remodeler got "one crew / the price never
 * moves / done in weeks" on every run, its own Voice line split three ways. Telling the writer not
 * to changed nothing, as with pain_points on 2026-09-23: an instruction loses to the list beside it.
 * So this step never sees the lists. It knows who the business is, what it sells and who buys, and
 * finds the reasons to buy in the buyer's life. The writer then makes each one true from the facts.
 *
 * Not pickBets (deleted 2026-10-11): that step read every fact and had to cite one per bet, so it
 * still started from them.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const STRATEGIST = "You are the strategist at the best performance ad shop in the world. Before anyone writes an ad, you decide which reasons to buy this client's money tests.";

export const anglesSchema = (count) => z.object({
  buyer_read: z.string().describe("The buyer in their own voice, two or three sentences: what they would say to a friend about the problem."),
  angles: z.array(z.object({
    angle: z.string().describe("The reason to buy, one plain line in the buyer's terms. No claim about the business: what this business can prove is checked later."),
    moment: z.string().describe("Where in the buyer's life it lands, one sentence."),
  })).length(count).describe(`The ${count} angles to test, strongest first, each a different person, desire, fear or moment.`),
});

/** Who the business is and who buys, without the fact lists. Pure. */
export function anglesPrompt({ research, count, ownerAsked = null, offered = [], alreadyMade = [], resultsSay = null }) {
  const s = research?.sections || {};
  const b = s.brand?.business || {};
  const p = s.product;
  const asked = String(ownerAsked || "").trim();
  return [
    STRATEGIST,
    `THE BUSINESS: ${b.name || "unnamed"}${b.industry ? ` (${b.industry})` : ""}. ${b.description || ""}`.trim(),
    p?.found ? `WHAT THIS CAMPAIGN SELLS: ${p.title}${p.price_display ? `, ${p.price_display}` : ""}.${p.description ? ` ${p.description}` : ""}` : null,
    s.brand?.buyer?.who ? `THE BUYER, in the owner's words: ${s.brand.buyer.who}` : null,
    asked ? `THE OWNER ASKED, in their words: "${asked}". Every angle serves it, in its own way.` : null,
    resultsSay ? `WHAT THE CAMPAIGN'S RESULTS SAY: ${resultsSay}` : null,
    alreadyMade.length ? `ADS ALREADY MADE, each a bet not to repeat:\n${alreadyMade.join("\n")}` : null,
    offered.length ? `ANGLES THIS OWNER HAS ALREADY SEEN FROM YOU:\n${offered.join("\n")}\nAt most one comes back, and only if you would still bet on it first.` : null,
    `Find the ${count} reasons to buy most worth testing for this buyer. They come from the buyer's life: the moment it hurts, what they tried that let them down, what they believe about this kind of product, what they want to be true, who else has a say. Lead with the strongest, even when the owner would name it too. After that, the owner is paying for the ones they would not think of. An angle any business in this category could run is weak: each one belongs to this business and this buyer. Keep them far apart: a different person, desire, fear or moment each, not one idea said ${count} ways.`,
  ].filter(Boolean).join("\n\n");
}

/**
 * One fast call (~9s); null when it fails, so the writer runs as before. Only for fresh bets: a
 * described ad, a regenerate, a reference and angles the owner typed already have theirs.
 */
export async function findAngles({ research, count, ownerAsked = null, offered = [], alreadyMade = [], resultsSay = null, meter = null }) {
  try {
    const { object } = await generateObjectWithFallback("analysis", {
      native: true, schema: anglesSchema(count), maxOutputTokens: 6000,
      messages: [{ role: "user", content: anglesPrompt({ research, count, ownerAsked, offered, alreadyMade, resultsSay }) }],
      providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "medium" } },
      ...(meter ? { meter } : { unmetered: "angle finder" }),
    }, "claude-sonnet-5");
    return object;
  } catch (err) {
    console.warn("[findAngles] failed, writing without:", err?.message);
    return null;
  }
}

/** The angles as the writer reads them, after its brief. Pure. */
export function anglesBlock(found) {
  if (!found?.angles?.length) return null;
  const lines = found.angles.map((a, i) => `${i + 1}. ${a.angle} (${a.moment})`);
  return `THE ANGLES, found from the buyer before anyone read the business's facts:\n${lines.join("\n")}\n`
    + "Make one ad per angle, in this order, and each ad's argument is its angle. [THE CLIENT] is how you make an angle true and believable, never where it comes from. When nothing there can honestly back an angle, make the ad without a claim about the business, or replace it with a reason to buy the owner has not written down.";
}
