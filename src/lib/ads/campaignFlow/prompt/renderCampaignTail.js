/**
 * The campaign's part of the prompt tail: what has been read and settled so far. Pure.
 *
 * ⚠️ BY WHAT EXISTS, NOT BY STEP (step 4 of the one-agent simplification, 2026-10-31). Each block
 * used to go only where its step used it, and the step's brief came last. Blot now decides what to
 * ask, so it sees everything settled: the research once it ran, the offer once recorded, the
 * angles and pictures once chosen, the strategy once written. The rules for using them live in
 * THE_WORK (simple/theWork.js).
 */
import { renderResearchBlock, RESEARCH_SCOPES } from "./renderResearchBlock";
import { renderStrategyBlock } from "./renderStrategyBlock";
import { renderConceptsBlock } from "./renderConceptsBlock";
import { renderOfferBlock } from "./renderOfferBlock";
import { splitAskedGaps } from "../research/gaps";
import { offerSettled } from "../offer/offerRecord";
import { formatMoney } from "@/lib/utils/money";

/** What nobody was asked for, or what the owner went ahead without, said before the build. Pure. */
export function assumedFrom(research) {
  const { reported } = splitAskedGaps(research?.gaps);
  const skipped = research?.continued_without_at ? (research.gaps || []) : reported;
  const lines = [...new Set([...reported, ...skipped].map((g) => `- ${g.label}: ${g.why}.`))];
  return lines.length ? ["WHAT YOU DON'T HAVE (nobody was asked for these, so say in the handoff what you used instead):", ...lines].join("\n") : null;
}

/** Where the setup stands, in one line, so Blot knows what is still open without a step name. Pure. */
export function setupStatus({ research, offer, ownAds, concepts, strategy, productCheck = null, setupDraft = null, currency = "USD" }) {
  if (!research) {
    // What a save kept before research could run: saying "nothing" here made Blot take back a save.
    const intake = productCheck?.intake || setupDraft?.intake || {};
    const kept = [
      intake.daily_budget_cents && `a budget of ${formatMoney(intake.daily_budget_cents, currency)} a day`,
      intake.goal && `the goal "${intake.goal}"`,
      intake.close_rate_pct && `a ${intake.close_rate_pct}% close rate`,
    ].filter(Boolean);
    if (!kept.length) return "[CAMPAIGN SETUP] Nothing is saved yet: the product, a daily budget and what they want come first.";
    const waiting = productCheck?.gaps?.length && !productCheck.continued_without_at
      ? ` Research waits on the product questions: ${productCheck.gaps.map((g) => g.label).join(", ")}.`
      : " Research runs once a budget and a goal are both saved.";
    return `[CAMPAIGN SETUP] Saved: ${kept.join(", ")}.${waiting}`;
  }
  const open = splitAskedGaps(research.gaps).asked.filter(() => !research.continued_without_at).map((g) => g.label);
  return `[CAMPAIGN SETUP] Research has run.${open.length ? ` Still to ask: ${open.join(", ")}.` : ""}`
    + ` Offer: ${offerSettled(offer) ? (offer.offer?.text || "none") : "not asked"}.`
    + ` Their own ads: ${ownAds?.answer || "not asked"}.`
    + ` Angles: ${concepts?.chosen?.length ? `${concepts.chosen.length} chosen` : "not chosen"}.`
    + ` Strategy: ${strategy?.current ? `v${strategy.current}${strategy.built_plan_id ? ", built" : ""}` : "not written"}.`;
}

export function renderCampaignTail({
  setupDraft = null, productCheck = null, research = null, strategy = null, offer = null, ownAds = null, concepts = null, images = null,
  productTitle = null, sharedImages = [], currency = "USD", creativeV2 = false,
} = {}) {
  return [
    setupStatus({ research, offer, ownAds, concepts, strategy, productCheck, setupDraft, currency }),
    research ? renderResearchBlock(research, { productTitle, sharedImages, scope: RESEARCH_SCOPES.FULL, creativeV2 }) : "",
    offerSettled(offer) ? renderOfferBlock(offer) : "",
    concepts?.chosen?.length ? renderConceptsBlock({ concepts, images, ownAds, research }) : "",
    strategy?.current ? renderStrategyBlock(strategy, { currency }) : "",
    research && !strategy?.current ? assumedFrom(research) : "",
  ].filter(Boolean).join("\n\n");
}
