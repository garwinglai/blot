/**
 * Price, check and save a proposed strategy. What propose_strategy runs.
 *
 * The strategy is priced for ITS objective and budget, which may differ from what the
 * owner opened with. When research already priced that objective, its cost projection
 * is reused, so the blueprint quotes the same cost the research did and no model call is
 * spent twice; only the arithmetic that depends on the strategy is redone. A strategy
 * with errors is returned to Blot to fix and never saved.
 */
import { priceCampaign } from "@/lib/ads/business/priceCampaign";
import { buildEconomicsPin } from "@/lib/ads/business/economicsPin";
import { mergeConversationKey } from "../mergeConversationKey";
import { readResearch } from "../research/researchRecord";
import { defaultReaders } from "../research/researchReaders";
import { withMoney } from "../prompt/factLines";
import { computeStrategyMath } from "./strategyMath";
import { checkStrategy, withSourcedFindings } from "./checkStrategy";
import { loadBusinessLocation } from "@/lib/ai/agents/strategist/loaders/tier1Loaders";
import { readOfferRecord, offerText } from "../offer/offerRecord";
import { ownerTyped } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { persistStrategyVersion, readStrategyRecord, currentStrategy } from "./strategyRecord";
import { adsFromConcepts } from "./adsFromConcepts";
import { buildConcepts } from "./buildConcepts";
import { readAnglePickRecord, chosenAngles } from "../angles/anglePickRecord";
import { readImagesRecord } from "../images/imagesRecord";
import { closeRateFor } from "@/lib/ads/business/valuePerResult";

/** The ads as they will run: the copy Blot wrote, on the concepts, angles and pictures the owner settled. */
function adsFor(conversation, productId, written, ownerIdeas) {
  return adsFromConcepts({
    concepts: buildConcepts(conversation, productId),
    angles: chosenAngles(readAnglePickRecord(conversation, { productId })),
    images: readImagesRecord(conversation, { productId }),
    written: written || [],
    ownerIdeas: ownerIdeas || [],
  });
}

/** Research's projection for this objective, in the shape priceCampaign reuses. */
function projectionFrom(research, objective) {
  const option = (research?.sections?.economics?.options || []).find((o) => o.objective === objective);
  const p = option?.projected;
  if (!(p?.cents > 0)) return null;
  return {
    objective,
    projected_cpa_range_cents: p.range?.mid > 0 ? p.range : { low: Math.round(p.cents * 0.8), mid: p.cents, high: Math.round(p.cents * 1.2) },
    projected_source: p.source || null,
    projected_confidence: p.confidence || null,
    projected_cpm_cents: p.cpm_cents || null,
  };
}

/** What Blot says when nothing priced a result: the truth, and no figure. */
export const NO_PRICE = "Nothing found prices a result on this campaign: no past campaign like it, and no published benchmark "
  + "for what this result costs. So it has no expected cost and no goal. Say so plainly, and never quote a cost per result "
  + "or a result count you do not have: the first real results will show what one costs.";

export async function recordStrategy({
  supabase, userId, conversationId, conversation, productId, strategy: proposed, industry = null, currency = "USD", transcript = [],
  readers = defaultReaders, price = priceCampaign, nowIso = new Date().toISOString(),
  // false prices and checks the strategy and saves nothing: how edit_plan with action goal shows the goal a
  // changed close rate, price or margin would give, before the owner has approved it.
  persist = true,
}) {
  const research = readResearch(conversation, { productId });
  if (!research) return { recorded: false, fix_these: ["Research has not run for this product yet, so there is nothing to argue a strategy from."] };
  // A close rate and a lead's worth are only ever what the owner said (here or saved on the product). Live 2026-09-14 the
  // strategy passed the $1,800 price as a lead's worth, and every lead was judged as a sale.
  const { ads, fix } = adsFor(conversation, productId, proposed.ads, proposed.owner_ideas);
  if (fix) return { recorded: false, fix_these: fix };
  // An owner's own goal (edit_plan with action goal) outlives Blot revising the strategy, for as long as the
  // campaign buys the same result: a goal per lead means nothing on a sales campaign.
  const prior = currentStrategy(readStrategyRecord(conversation, { productId }))?.strategy;
  const strategy = withSourcedFindings({
    ...proposed,
    ads,
    close_rate_pct: research.intake?.close_rate_pct ?? null,
    lead_value_cents: research.intake?.lead_value_cents ?? null,
    // Carried only when the key is ABSENT (a model's proposal never has it). An explicit null is a
    // re-price clearing the owner's goal, and must stay null.
    owner_goal_cents: "owner_goal_cents" in proposed ? proposed.owner_goal_cents
      : (prior?.owner_goal_cents && prior.objective === proposed.objective ? prior.owner_goal_cents : null),
  }, research.sections);
  if (!strategy.ads.length) return { recorded: false, fix_these: ["No concepts are chosen for this campaign yet, so there is nothing to build a strategy around."] };
  const chosen = research.intake?.lead_destination;
  if (chosen && strategy.objective === "LEADS" && strategy.lead_destination !== chosen) {
    return { recorded: false, fix_these: [`The owner chose ${chosen === "WEBSITE" ? "their website" : "an Instant Form"} for where leads go, so lead_destination is ${chosen}.`] };
  }

  const io = { supabase, userId };
  const [product, market] = await Promise.all([
    readers.loadProduct({ ...io, productId }),
    readers.loadMarket(io).catch(() => null),
  ]);
  // What the owner said in this chat, else the rate saved on the product (2026-11-03): an answer
  // given once is not asked again.
  strategy.close_rate_pct = closeRateFor({ intake: research.intake, product });
  const reused = projectionFrom(research, strategy.objective);
  const priorKnowledge = reused ? null : await readers.loadPriorKnowledge({ ...io, productId, objective: strategy.objective }).catch(() => null);
  const priced = await price({
    objective: strategy.objective, product, dailyBudgetCents: strategy.daily_budget_cents, industry,
    brandRecognition: market?.brandRecognition, tax: market?.tax,
    closeRatePct: strategy.close_rate_pct, leadValueCents: strategy.lead_value_cents,
    // ⚠️ A MISMATCH DROPS IT, "WE NEVER ASKED" DOES NOT. The guard is right that "my leads cost
    // $40" must not price a SALES campaign — but a null intake objective means the owner named a
    // GOAL ("signups") and never a campaign type, which is 66 of the 82 conversations on record.
    // Reading unknown as mismatch threw away the owner's own cost figure four times out of five,
    // and that figure is the one piece of evidence that outranks a category benchmark. Same rule
    // as planCommitment's: a value nobody could read is "cannot tell", never "it moved".
    statedCpaCents: !research.intake?.objective || research.intake.objective === strategy.objective
      ? research.intake?.stated_cost_per_result_cents ?? null
      : null,
    pin: reused, priorKnowledge,
  });

  const math = computeStrategyMath({
    strategy, priced, product, nowIso, delivery: research.sections?.account?.delivery || null,
    pastUsed: research.sections?.account?.past?.used || null,
  });
  // The two numbers the campaign is planned and judged on, made once (planGoal.js). Written onto
  // the strategy so every reader after this (build, plan, report, analyzer) reads the same pair
  // and nothing downstream re-prices them.
  if (math.plan_goal) {
    Object.assign(strategy, {
      plan_goal: math.plan_goal,
      expected_cost_per_result_cents: math.expected_cost_cents,
      goal_cost_per_result_cents: math.goal_cost_cents,
      goal_cost_basis: math.goal_cost_basis,
      goal_cost_why: math.plan_goal.goal.why,
    });
  }
  // Read only when the strategy asks for a radius, which is the one scope that needs a point.
  const located = strategy.geo?.scope === "local" ? await loadBusinessLocation({ supabase, userId }).catch(() => undefined) : undefined;
  const a = located?.address;
  const hasStreetAddress = located === undefined ? null : Boolean(a?.line1 && Number.isFinite(a?.latitude) && Number.isFinite(a?.longitude));
  const { errors, warnings } = checkStrategy({
    strategy, sections: research.sections, math, priced, hasStreetAddress,
    pageUrl: product ? product.product_url || null : research.sections?.product?.url || null,
    ownerDestination: research.intake?.lead_destination || null,
    offer: offerText(readOfferRecord(conversation, { productId })),
    typed: ownerTyped(transcript),
  });
  if (errors.length) return { recorded: false, fix_these: errors };
  if (!persist) return { recorded: false, dry_run: true, strategy, math, numbers: withMoney(math, currency) };

  const writeIo = { supabase, userId, conversationId, conversation };
  const saved = await persistStrategyVersion({ ...writeIo, productId, strategy, math, warnings, nowIso });
  if (!saved.persisted) return { recorded: false, fix_these: ["The strategy could not be saved. Call build_campaign with action plan again."] };

  // The plan brief reads its projection off this pin, so the built plan quotes the cost the owner agreed to.
  const range = priced.projected?.range?.mid > 0 ? priced.projected.range : reused?.projected_cpa_range_cents;
  const pin = buildEconomicsPin({
    productId, objective: strategy.objective, objectiveOrigin: "user_stated",
    projectedCpaCents: priced.projected?.cents, projectedRangeCents: range,
    projectedSource: priced.projected?.source, projectedConfidence: priced.projected?.confidence,
    engine: "campaign_strategy", pinnedAtIso: nowIso,
  });
  if (pin) await mergeConversationKey({ ...writeIo, key: "economics_pin", mutate: () => ({ ...pin, projected_cpm_cents: priced.projected?.cpm_cents || null }) });

  const record = readStrategyRecord(conversation, { productId });
  return {
    recorded: true,
    version: record?.current || null,
    numbers: withMoney(math, currency),
    ...(!math.plan_goal && { no_price: NO_PRICE }),
    tradeoffs: warnings.map((w) => w.say),
  };
}
