/**
 * The one ad writer: the chat's tools and the test script (creativeEval) both write ads here.
 *
 * ⚠️ ONE WRITER, SO A TEST ROUND PREDICTS A CAMPAIGN (owner call 2026-10-02). The test graded A−
 * and the dogfood B on the same brief, because the chat wrote its ads inside a 150k-token turn
 * that also held the old shot menu and the brand colors. Here the prompt is only the client, the
 * offer, what the owner asked for and the brief, and a refused set is sent back, as the chat used to.
 */
import { referenceBlock, SCREEN_LINE } from "./reference/referenceBrief";
import { CAROUSEL_BRIEF } from "./carousel/carouselIdea";
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { renderResearchBlock, RESEARCH_SCOPES } from "@/lib/ads/campaignFlow/prompt/renderResearchBlock";
import { renderOfferBlock } from "@/lib/ads/campaignFlow/prompt/renderOfferBlock";
import { renderAdWriterBrief } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { photoLine } from "./photographed";

/** The whole prompt, by job ("menu", "more", "typed"; see renderAdWriterBrief). Pure. */
export function adWriterPrompt({ kind = "menu", research, productTitle = null, offer = null, ownerAsked = null, reference = null, screen = false, carousel = false, ...briefCtx }) {
  const asked = String(ownerAsked || "").trim();
  return [
    renderResearchBlock(research, { productTitle, scope: RESEARCH_SCOPES.CREATIVE, creativeV2: true }),
    renderOfferBlock(offer),
    asked ? `[THE OWNER ASKED] What they said in this chat about the ads, in their words: "${asked}"` : null,
    // An ad the owner gave to build from, and a screenshot of theirs to show (migration item 4).
    referenceBlock(reference),
    screen ? SCREEN_LINE : null,
    renderAdWriterBrief(kind, { research, ...briefCtx }),
    // A product or a service is photographed, every ad; only software is set all in type (photographed.js).
    reference ? null : photoLine(research),
    // A campaign ad made as a carousel: one ad, cards in swipe order (carousel/carouselIdea.js).
    carousel ? CAROUSEL_BRIEF : null,
  ].filter(Boolean).join("\n\n");
}

const REPAIRS = 2;

/**
 * The ads a refused set can be fixed by rewriting alone, as positions, or null when the whole set
 * has to go back: a fault that is still there without the bad ads belongs to the set.
 */
export function adsAtFault(object, check) {
  const ads = object?.ads || [];
  const bad = ads.flatMap((ad, i) => (check({ ...object, ads: [ad] }).length ? [i] : []));
  if (!bad.length || bad.length === ads.length) return null;
  return check({ ...object, ads: ads.filter((_, i) => !bad.includes(i)) }).length ? null : bad;
}

/** The set without the ads still at fault, or null when a fault belongs to the set. Pure. */
export function withoutFaultedAds(object, check) {
  const ads = (object?.ads || []).filter((ad) => !check({ ...object, ads: [ad] }).length);
  const kept = { ...object, ads };
  return check(kept).length ? null : kept;
}

/**
 * Writes, checks, and sends a refused set back, twice at most.
 *
 * ⚠️ ONLY THE ADS AT FAULT ARE REWRITTEN. A menu refused for one invented number used to be
 * written again whole (~20-30s of Opus), and a set still refused went back to the chat, which
 * asked for a fresh one. Now the writer sees its whole set and sends back only the ads named,
 * so the rest stay exactly as checked, under the same checks.
 * @param {{ prompt: string, schema: import("zod").ZodTypeAny, check: (object) => string[], meter?: object, repairs?: number }} args
 *   repairs: how many times a refused set goes back. The chat asks for one, since the owner is
 *   waiting on the drawing too.
 * @returns {Promise<{ object, firstFaults: string[], faults: string[] }>} faults are what is still wrong after the repairs
 */
export async function writeAdIdeas({ prompt, schema, check, judge = null, meter = null, repairs = REPAIRS }) {
  const call = (messages, shape = schema) => generateObjectWithFallback("analysis", {
    native: true,
    schema: shape, messages, maxOutputTokens: 16000,
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "high" } },
    ...(meter ? { meter } : { unmetered: "ad idea writer" }),
  }, "claude-opus");
  // Sends the set back once with what was wrong: only the ads at fault when they alone hold it.
  const element = schema?.shape?.ads?.element;
  const resend = async (object, fixThese, bad) => {
    const before = [{ role: "user", content: prompt }, { role: "assistant", content: JSON.stringify(object) }];
    const sentBack = JSON.stringify({ recorded: false, fix_these: fixThese });
    if (!bad || !element) {
      return (await call([...before, { role: "user", content: `That set was sent back: ${sentBack}\nSend the whole set again with every one fixed.` }])).object;
    }
    const named = bad.map((i) => `ad ${i + 1} ("${object.ads[i].argument}")`).join(", ");
    const { object: fixed } = await call([...before, {
      role: "user",
      content: `That set was sent back: ${sentBack}\nThe faults are in ${named} of your list. Send only those ${bad.length} again, in that order, each fixed and still a different bet from every other ad in the set and every ad the brief says is already made.`,
    }], z.object({ ads: z.array(element).length(bad.length) }));
    const ads = [...object.ads];
    bad.forEach((at, k) => { ads[at] = fixed.ads[k]; });
    return { ...object, ads };
  };
  let { object } = await call([{ role: "user", content: prompt }]);
  const firstFaults = check(object);
  let faults = firstFaults;
  let before = null;
  for (let round = 0; faults.length && round < repairs; round += 1) {
    before = faults;
    object = await resend(object, faults, adsAtFault(object, check));
    faults = check(object);
  }
  // ⚠️ A FAULT THE LAST REWRITE MADE GOES BACK ONCE MORE (live carousel 2026-10-05): fixing card 3,
  // the rewrite set a 43-character customer quote as its headline, and with no round left the owner
  // was told to tighten it. A fault that was already there and survived is reported, not chased.
  if (before && faults.some((f) => !before.includes(f))) {
    object = await resend(object, faults, adsAtFault(object, check));
    faults = check(object);
  }
  // A judgment code cannot make (an idea re-arguing an ad the campaign has: sameBet.js), asked once
  // after the checks. Only the ads it names go back, the rest stay as written.
  const judged = judge && element ? await judge(object) : [];
  if (judged.length) {
    object = await resend(object, judged.map((j) => j.fault), judged.map((j) => j.index));
    faults = check(object);
    // ⚠️ THE JUDGE'S REWRITE IS CHECKED AND SENT BACK ONCE MORE (dogfood 2026-10-05): told its third
    // idea re-argued Ad 1, the writer swapped in Ad 2's argument, the check caught it, and with no
    // round left the owner was offered Ad 2 again.
    if (faults.length) {
      object = await resend(object, faults, adsAtFault(object, check));
      faults = check(object);
    }
  }
  return { object, firstFaults, faults };
}
