/**
 * Which reasons to buy a campaign bets on, decided before any ad is made (owner call 2026-10-05).
 *
 * ⚠️ WHAT TO BET ON AND HOW TO SHOW IT ARE TWO JOBS. Asked for finished ads straight away, the
 * writer picked the facts easiest to draw: every Blot menu since 2026-10-02 was the same four (chat
 * with it, agencies turn you away, one photo becomes 20 ads, a morning review). Laying out the
 * reasons first changed nothing while the same call also drew them (angle round 1). Here the
 * reasons are laid out and the strongest picked, and the writer only makes an ad for each.
 * Principles only, no list of good angles: the judgment is the model's.
 */
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { renderResearchBlock, RESEARCH_SCOPES } from "@/lib/ads/campaignFlow/prompt/renderResearchBlock";
import { renderOfferBlock } from "@/lib/ads/campaignFlow/prompt/renderOfferBlock";
import { offeredBlock } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { seenAgain } from "./offeredBefore";
import { judgeRepeats } from "./sameBet";
import { adWriterPrompt } from "./writeAdIdeas";

const STRATEGIST = "You are the strategist at the best performance ad shop in the world. Before anyone makes an ad, you decide what this client's money bets on: the reasons this buyer would act that are worth paying to test.";

export const pickBetsSchema = (count) => z.object({
  buyer_read: z.string().describe("The buyer in their own voice, two or three sentences: what they would say to a friend about the problem."),
  bets: z.array(z.object({
    bet: z.string().describe("A reason this buyer might act, one plain line in their terms."),
    true_because: z.string().describe("What in [THE CLIENT], [OFFER] or the owner's words makes this true for this business, or \"\" when nothing does."),
  })).min(6).max(14).describe("8 to 12 reasons, as far apart as you can make them. A reason lives in the buyer's life; what the product does only makes one true."),
  picks: z.array(z.object({
    bet: z.string().describe("One of your bets, word for word."),
    why: z.string().describe("Why it is among the strongest for this buyer now, in one sentence."),
  })).length(count).describe(`The ${count} to test, strongest first.`),
});

/** The strategist's whole prompt. Pure. */
export function pickBetsPrompt({ research, productTitle = null, offer = null, ownerAsked = null, count, alreadyMade = [], offered = [], resultsSay = null }) {
  const asked = String(ownerAsked || "").trim();
  return [
    renderResearchBlock(research, { productTitle, scope: RESEARCH_SCOPES.CREATIVE, creativeV2: true }),
    renderOfferBlock(offer),
    asked ? `[THE OWNER ASKED] What they said in this chat about the ads, in their words: "${asked}"` : null,
    STRATEGIST,
    alreadyMade.length ? `THIS CAMPAIGN'S ADS:\n${alreadyMade.join("\n")}\nEvery pick is a reason none of these argue.` : null,
    resultsSay ? `WHAT THE RESULTS SAY: ${resultsSay}` : null,
    offeredBlock(offered),
    `Lay out the bets, then pick the ${count} strongest to test, strongest first. Strong means most likely to move this buyer and backed by something true. Each pick differs from the others in what it appeals to and in the fact that proves it.`
    + " How easy a bet is to picture does not make it strong: showing it is the ad maker's job."
    + " When the owner said what they want, the picks serve it.",
  ].filter(Boolean).join("\n\n");
}

/** What is wrong with a set of picks, in code. Pure. */
export function checkPicks(object, offered = []) {
  const listed = new Set((object?.bets || []).map((b) => String(b.bet).trim()));
  const picks = object?.picks || [];
  const faults = picks.flatMap((p, i) => (listed.has(String(p.bet).trim()) ? [] : [`Pick ${i + 1} ("${p.bet}") is not one of your bets word for word.`]));
  const seen = new Set();
  picks.forEach((p, i) => {
    const key = String(p.bet).trim();
    if (seen.has(key)) faults.push(`Pick ${i + 1} ("${p.bet}") is picked twice.`);
    seen.add(key);
  });
  return [...faults, ...seenAgain(picks.map((p) => ({ argument: p.bet })), offered).map((f) => f.replace(/^Ad (\d+)/, "Pick $1").replace(/ad (\d+)\./, "pick $1."))];
}

/**
 * @returns {Promise<{ buyer_read: string, bets: object[], picks: { bet: string, why: string }[], faults: string[] }>}
 */
export async function pickBets(args, { meter = null } = {}) {
  const prompt = pickBetsPrompt(args);
  const schema = pickBetsSchema(args.count);
  const call = (messages) => generateObjectWithFallback("analysis", {
    native: true,
    schema, messages, maxOutputTokens: 8000,
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "high" } },
    ...(meter ? { meter } : { unmetered: "bet picker" }),
  }, "claude-opus");
  /**
   * ⚠️ A PICK THE CAMPAIGN ALREADY ARGUES IS JUDGED, NOT TRUSTED (2026-10-06). Asked for five more under a
   * menu, three of five picks re-argued menu ads in other words ("agencies turned me away" under "you got
   * rejected for spending too little"). The prompt says so; the same-bet judge holds it.
   */
  const faultsOf = async (o) => [
    ...checkPicks(o, args.offered),
    ...(await judgeRepeats((o?.picks || []).map((p) => ({ argument: p.bet })), args.alreadyMade || [], { meter }))
      .map((r) => r.fault.replace(/^Idea (\d+)/, "Pick $1").replace("Make it a reason", "Pick a reason")),
  ];
  let { object } = await call([{ role: "user", content: prompt }]);
  let faults = await faultsOf(object);
  if (faults.length) {
    ({ object } = await call([
      { role: "user", content: prompt }, { role: "assistant", content: JSON.stringify(object) },
      { role: "user", content: `Those picks were sent back: ${JSON.stringify({ fix_these: faults })}\nSend the whole answer again with the picks fixed.` },
    ]));
    faults = await faultsOf(object);
  }
  return { ...object, faults };
}

/**
 * The writer's prompt on bets picked first, or null when the picking failed, and the caller writes
 * as it did before. `brief` is what the writer's brief reads besides the picks (imageOnly, forMenu).
 */
export async function promptOnPickedBets({ research, productTitle = null, offer = null, ownerAsked = null, count, alreadyMade = [], offered = [], resultsSay = null, ...brief }, { meter = null } = {}) {
  const picked = await pickBets({ research, productTitle, offer, ownerAsked, count, alreadyMade, offered, resultsSay }, { meter }).catch((err) => {
    console.warn("[pickBets] failed, writing without picks:", err?.message);
    return null;
  });
  if (!picked?.picks?.length) return null;
  return adWriterPrompt({ kind: "bets", research, productTitle, offer, ownerAsked, picks: picked.picks, alreadyMade, ...brief });
}
