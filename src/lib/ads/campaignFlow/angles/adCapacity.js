/**
 * How many ads this budget can actually read, for the step that decides how many to write.
 *
 * ⚠️ THE ONE NUMBER THE ADS STEP IS ALLOWED TO SEE FROM THE MONEY. Scoping that step to
 * the creative half (renderResearchBlock) was right: the angles arrived buried in page
 * load times and budget maths, and withholding the figures is what fixed it. But the same
 * change that let Blot decide how many ads an angle takes handed it a decision the budget
 * bounds, with the budget removed — so a $50/day dogfood shipped 6 ads, at $8.33 a day
 * each, against a category estimate of $94 a lead. None of the six could produce a single
 * result in a week. The set looked like a test and could not have been read.
 *
 * So this computes the ceiling server-side and hands over the COUNT and one sentence
 * saying where it came from. The pricing table, the projected cost, the account and the
 * page audit all stay withheld. A step that cannot see a figure cannot volunteer it; a
 * step that cannot see the SIZE of its own test writes one that cannot be read.
 *
 * ⚠️ THE FIGURE SHIPS INSIDE ITS OWN EXPLANATION, same rule as `projected_cost_basis` and
 * `learning_floor_basis`. A labelled bare number is one a model in a hurry quotes without
 * its basis, which is how "$94 a lead" reached an owner in chat with nothing saying it was
 * a category estimate. Here the count and its reason are one string.
 *
 * Not a cap and not a gate — Blot can write more and say why (feedback_no_hard_blocks).
 * What it cannot do any more is write more without knowing. Pure.
 */
import { formatMoney } from "@/lib/utils/money";
import { computeCreativeCapacity } from "@/lib/ads/business/creativeCapacity";

/** Meta's consolidated default: one broad ad set, creative variety inside it. */
const AD_SET_COUNT = 1;
/** The window a first read is sized against. The strategy sets the real duration later. */
const EVAL_DAYS = 7;

const EVENT = { SALES: "PURCHASE", LEADS: "LEAD" };

/**
 * The priced option this test would actually run, so the ceiling is sized against the
 * cost of the result being bought. A lead is not a sale and their costs are not
 * interchangeable — picking the wrong one sizes the whole set wrong.
 */
function pricedOption(economics, intake) {
  const options = (economics?.options || []).filter((o) => o?.priced);
  if (!options.length) return null;
  if (intake?.objective) return options.find((o) => o.objective === intake.objective) || options[0];
  if (economics?.leads_likely) return options.find((o) => o.objective === "LEADS") || options[0];
  return options[0];
}

/**
 * What one result is expected to COST, which is what decides readability — not what it
 * could afford to cost. Break-even is a ceiling on price; results arrive at the real one,
 * and an ad is readable when enough of them have arrived.
 */
function targetCostCents(research, option) {
  const stated = research?.intake?.stated_cost_per_result_cents;
  if (stated > 0) return { cents: stated, source: "owner" };
  const projected = option?.projected?.cents;
  if (projected > 0) return { cents: projected, source: "estimate" };
  return { cents: null, source: null };
}

/**
 * @returns {{ max_ads: number, sentence: string, confidence: string, per_ad_week_display: string }|null}
 *   null when there is no budget to size against, which renders nothing rather than
 *   asserting a ceiling nobody can stand behind.
 */
export function deriveAdCapacity(research) {
  const intake = research?.intake || {};
  const budget = intake.daily_budget_cents;
  if (!(budget > 0)) return null;

  const currency = intake.currency || "USD";
  const money = (c) => formatMoney(c, currency);
  const option = pricedOption(research?.sections?.economics, intake);
  const target = targetCostCents(research, option);
  const noun = option?.result_noun || "result";

  const capacity = computeCreativeCapacity({
    dailyBudgetCents: budget,
    targetCpaCents: target.cents,
    adSetCount: AD_SET_COUNT,
    optimizationEvent: EVENT[option?.objective] || null,
    durationDays: EVAL_DAYS,
  });

  const maxAds = capacity.total_creatives;
  const perAdWindow = capacity.spend_per_creative_daily_cents * capacity.days_to_evaluate;
  const head = `${money(budget)} a day realistically funds about ${maxAds} ad${maxAds === 1 ? "" : "s"}`;

  // No cost to size against: the ceiling is a rough floor of spend per ad, and says so.
  if (!target.cents) {
    return {
      max_ads: maxAds,
      confidence: capacity.confidence,
      per_ad_week_display: money(perAdWindow),
      sentence: `${head}, on a rough floor of ${money(1000)} a day each. Nothing has measured what a ${noun} costs on this account yet, so this is a starting point, not a measured ceiling.`,
    };
  }

  /**
   * ⚠️ THE COST PER RESULT IS SIZED AGAINST AND NEVER NAMED. It is the input to this
   * arithmetic and it is still the handoff's to tell them — the first draft of this
   * sentence read "against an estimated $94 a lead", which put the pricing table's own
   * headline number into the one block this step can see while the brief told Blot not to
   * mention what a result costs. That is an instruction competing with its own context,
   * which is the thing scoping this step fixed in the first place.
   *
   * What stays is the arithmetic the OWNER can check without it: their daily budget, the
   * ad count, and what each ad gets over a week. `${noun}` is used only to say what the
   * ads would be short OF, never what one costs.
   */
  const tight = capacity.confidence === "tight";

  return {
    max_ads: maxAds,
    confidence: capacity.confidence,
    per_ad_week_display: money(perAdWindow),
    sentence: `${head}. Each ad needs a real share of the budget behind it before its results mean anything, and at ${maxAds} ads this budget gives each about ${money(perAdWindow)} over a week`
      + (tight
        ? ` — so even ${maxAds} is tight, and more than ${maxAds} would leave every ad short of a single ${noun}.`
        : `, which is enough to tell them apart. Past that, no ad gets enough to say anything.`),
  };
}

/**
 * The budget line as it applies to THE SET THAT WAS ACTUALLY WRITTEN.
 *
 * ⚠️ THE CEILING AND THE COUNT ARE BOTH RENDERED IN CODE NOW, SO THEY HAVE TO AGREE. Live
 * 2026-09-21: the document opened "$50 a day realistically funds about 2 ads... more than
 * 2 would leave every ad short of a single lead", and the block directly beneath it was
 * headed "The 3 ads we'll test". Two code-rendered lines contradicting each other, one
 * line apart. While the message was the model's to write this was a prompt rule ("say that
 * you went over it, and why"); now the model's prose is discarded, so the reconciliation
 * has to be here.
 *
 * Going over is still a real call Blot is allowed to make (feedback_no_hard_blocks). What
 * this does is make the message honest about it: the ceiling, that the set clears it, and
 * what that costs the read. WHY it was worth it is Blot's, and belongs in `opening`.
 *
 * @returns {string} "" when there is no budget to size against. Pure.
 */
export function capacityLine(research, adCount) {
  const capacity = deriveAdCapacity(research);
  if (!capacity) return "";
  if (!(adCount > capacity.max_ads)) return capacity.sentence;

  const intake = research?.intake || {};
  const money = (c) => formatMoney(c, intake.currency || "USD");
  const perAdWindow = Math.round((intake.daily_budget_cents * EVAL_DAYS) / adCount);
  return `${money(intake.daily_budget_cents)} a day reads about ${capacity.max_ads} ad${capacity.max_ads === 1 ? "" : "s"} cleanly, and this set has ${adCount}. They split the same budget, so each one gets about ${money(perAdWindow)} over a week rather than ${capacity.per_ad_week_display}, and it takes longer before the results tell you which is winning.`;
}
