/**
 * Read out of the conversation whether the owner has named a promotion for this campaign.
 *
 * ⚠️ IT RUNS ON THE SERVER BEFORE THE TURN'S PROMPT EXISTS, like every other step in this
 * flow, and for the same reason: the phase and the tool set are both resolved once at the
 * top of a turn, so a step that closes inside a tool closes after the turn has already
 * decided what it can do. That is how an owner's answer became "writing those now" and
 * nothing, live, on the assets beat.
 *
 * ⚠️ IT ALSO RUNS ON THE TURN THE BUDGET AND GOAL CLOSE, so an owner who opened with
 * "run 20% off for me" is never asked. That is the whole of "don't ask if they already
 * told you", and it cannot work from inside the step it would skip.
 *
 * A fast, non-reasoning model, because the owner is waiting. Nothing it returns is trusted
 * on its own — `verifyOffer` is the pure half.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";

const RECENT_MESSAGES = 12;
const MAX_OFFER = 120;

export const offerSchema = z.object({
  answered: z.boolean().describe(
    "True only when the owner has actually named a promotion for this campaign, or said they have none. "
    + "False when they have not been asked yet, or said something else.",
  ),
  has_none: z.boolean().describe("True when they said there is no promotion to run."),
  /**
   * ⚠️ THE DEFINITION IS THE WHOLE FIELD. Left looser, every SaaS returns its free trial
   * and every service returns its free consultation, and the step proposes back to the
   * owner the thing they already do — which is the failure this beat was ruled on.
   */
  offer: z.string().nullable().describe(
    "The promotion in the owner's own words, one short line under 120 characters, or null. "
    + "It must COST THEM MARGIN: a discount, free shipping, a bundle, an extended or refunded "
    + "guarantee, a gift with purchase. A free trial, free demo, free consultation, free quote "
    + "or free shipping threshold they already advertise year-round is NOT a promotion for this "
    + "campaign — it is how the business already sells, and it belongs in the copy either way. "
    + "Null when they named nothing that costs them margin.",
  ),
  quote: z.string().nullable().describe("The owner's own words this was read from, copied exactly from their message. Null when they named nothing."),
});

/**
 * What survives. Pure.
 *
 * Returns `undefined` when there is nothing to record, which leaves the step open rather
 * than closing it on a guess. `null` is a real answer — "no promotion" — and closes it.
 * The three states are the whole state machine and collapsing any two breaks the step.
 */
export function verifyOffer(object, transcript = []) {
  if (!object?.answered) return undefined;
  if (object.has_none) return null;

  const text = typeof object.offer === "string" ? object.offer.trim() : "";
  if (!text) return null;

  /**
   * ⚠️ QUOTE-GATED, like every other field the owner is held to. A promotion Blot invented
   * is a discount the business never agreed to give, printed in an ad and priced into the
   * plan's break-even. The gate is loose on wording and strict on existence: the quote has
   * to be something they really typed.
   */
  const said = (transcript || [])
    .filter((m) => m?.role === "user")
    .slice(-RECENT_MESSAGES)
    .map((m) => String(m.content || "").toLowerCase())
    .join(" \n ");
  const quote = typeof object.quote === "string" ? object.quote.trim().toLowerCase() : "";
  if (!quote || !said.includes(quote.slice(0, 24))) return undefined;

  return { text: text.slice(0, MAX_OFFER), source: "owner_stated" };
}

/**
 * @returns {Promise<{text: string, source: string}|null|undefined>} the promotion, null for
 *   "there is none", undefined when they have not answered.
 */
export async function extractOffer({ transcript = [], meter } = {}) {
  const recent = (transcript || []).slice(-RECENT_MESSAGES)
    .map((m) => `${m.role === "user" ? "OWNER" : "BLOT"}: ${String(m.content || "").slice(0, 1200)}`)
    .join("\n\n");
  if (!recent.trim()) return undefined;

  try {
    /**
     * ⚠️ THE TIER IS POSITIONAL. `generateObjectWithFallback(tier, options)` — passing one
     * object put the object itself where the tier goes, `CHAINS[{...}]` came back
     * undefined, and every call threw "[Router] Unknown tier: [object Object]" before it
     * reached a model. The catch below turned that into `undefined`, which reads exactly
     * like "they have not answered", so the step quietly stayed open on every typed offer
     * from the day it shipped. Only the button ever worked, because the button is matched
     * without a model call. Live 2026-09-23: the owner typed "i want to offer 20% off",
     * Blot replied "Good, 20% off it is", and nothing was recorded.
     */
    const { object } = await generateObjectWithFallback("fast", {
      schema: offerSchema,
      system:
        "You are reading a campaign conversation to find whether the advertiser named a PROMOTION for this "
        + "campaign. A promotion costs them margin: a discount, free shipping, a bundle, a gift, a refunded "
        + "guarantee. A free trial, demo, consultation or quote they offer year-round is not one. Report only "
        + "what they actually said.",
      prompt: recent,
      temperature: 0,
      meter,
      // Haiku, like the other step readers (extractIntake, extractCreativeUses). The fast
      // chain leads with o4-mini, a reasoning model, and this read blocks the reply.
    }, "claude-haiku");
    return verifyOffer(object, transcript);
  } catch (err) {
    console.error("[extractOffer] failed:", err?.message || err);
    // A failed read costs the answer, never the turn: the step stays open and they get asked.
    return undefined;
  }
}
