/**
 * What this plan promised, for the chat prompt — the components the owner's new information can
 * move.
 *
 * ⚠️ IT EXISTS BECAUSE THE REVIEW TURN COULD NOT SEE THE PLAN'S OWN CASE. Once a draft is built,
 * the only plan block in the prompt is CURRENT PLAN STRUCTURE: ad sets, budget, objective, and the
 * fields the draft cannot launch without. None of that is what an owner comes back about. They
 * come back with "a third of them close, not a tenth" and "I rebuilt the page" — and the goal cost,
 * what it rests on, break-even, what the test asks and what Blot said to fix were all in the
 * handoff message and nowhere a later turn reads. So Blot could agree warmly with a number that
 * had just broken the plan's whole case, because the case was not in front of it.
 *
 * The commitment is immutable by design (see planCommitment.js), which is exactly what makes it
 * the right thing to check new information against: it is what the owner was told.
 *
 * Pure. No IO.
 */

import { formatMoney } from "@/lib/utils/money";
import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { readOpenItems } from "@/lib/ads/plan/planOpenItems";

const OBJECTIVE_RESULT = { SALES: "sale", LEADS: "lead", TRAFFIC: "visit", AWARENESS: "impression", ENGAGEMENT: "engagement" };

/** What one result is called here, so every figure below reads as the same thing. */
function resultNoun(commitment, planData) {
  const o = String(commitment.settings?.objective || planData?.objective || "").replace("OUTCOME_", "").toUpperCase();
  return OBJECTIVE_RESULT[o] || "result";
}

/**
 * The ad and angle counts, where a missing angle count means UNKNOWN rather than one.
 *
 * ⚠️ MEASURED: 14 OF 15 REAL PLANS CARRY `angle_count: 0`. `currentSettings` takes it from
 * `getAdAndAngleCounts`, which cannot derive it from most built plan shapes, and planCommitment's
 * own rule for that state is that a value nobody could read is "cannot tell" — never a number. The
 * first version of this line read `angle_count || 1`, which both printed "3 ads across 1 angles"
 * and asserted a one-angle test on a plan whose test compares TWO angles. Saying "3 ads" is true.
 */
function adsAndAngles(settings) {
  if (!settings?.ad_count) return null;
  const angles = Number.isFinite(settings.angle_count) && settings.angle_count > 0 ? settings.angle_count : null;
  if (!angles) return `${settings.ad_count} ads`;
  return `${settings.ad_count} ads across ${angles} ${angles === 1 ? "angle" : "angles"}`;
}

function sizedOn(settings, noun, money) {
  if (!settings) return null;
  const bits = [
    settings.daily_budget_cents ? `${money(settings.daily_budget_cents)}/day` : null,
    settings.duration_days ? `${settings.duration_days} days` : null,
    adsAndAngles(settings),
    settings.objective || null,
    settings.geo_scope || null,
    settings.offer_type ? `offer: ${settings.offer_type}` : null,
    settings.audience_mode || null,
  ].filter(Boolean);
  return bits.length ? `SIZED ON: ${bits.join(" · ")} — the settings the ${noun} count was worked out from.` : null;
}

/**
 * ⚠️ THE CURRENCY IS PASSED IN, NEVER DEFAULTED. `formatMoney` falls back to USD, and a prompt
 * that prints a EUR account's goal as dollars has Blot quoting a figure that is wrong by the
 * exchange rate in the one block the whole review is checked against. Same failure as a money
 * component rendered outside its provider.
 */
export function renderPlanPromise(planData, { isLive = false, currency = "USD" } = {}) {
  const c = readCommitment(planData);
  if (!c) return "";
  const noun = resultNoun(c, planData);
  const money = (cents) => formatMoney(cents, currency);

  const lines = [
    "[WHAT THIS PLAN PROMISED — the components new information moves]",
    `Written when the draft was built: it is what you told the owner, so it is what a read grades you against. When they tell you a number they have worked out, or something they have changed or fixed, check it against THESE components and say plainly which of them it moves — and which it does not.`,
    /**
     * ⚠️ IT SAYS THE GOAL IS STILL RE-SETTABLE, BECAUSE THE OLD WORDING TALKED BLOT OUT OF IT. This
     * line read "and never edited since", and live 2026-09-25 that framing beat the tool: the owner
     * gave a measured $95 against a $70 benchmark, Blot said "I shouldn't keep the goal where it is
     * once better evidence exists", the owner said reset it — and Blot refused with "it's locked in
     * as what this campaign launched with", on a draft that had never launched. A block describing
     * a record as immutable will be read as forbidding the tool that changes it.
     */
    `The goal moves only on the owner's approval: revise_goal shows them a card with the old and new goal, and nothing changes until they approve it. Never tell them the goal is locked in, and never say it has changed before they approve.`,
    "",
    `GOAL: ${money(c.goal_cost_per_result_cents)} per ${noun}${c.goal_roas ? ` (${c.goal_roas}x return on ad spend)` : ""}${c.goal_cost_basis ? `, resting on ${c.goal_cost_basis.replace(/_/g, " ")}` : ""}. What you aim for and are graded against.`,
    c.goal_cost_why ? `  Why: ${c.goal_cost_why}` : null,
    c.goal_realistic
      ? `REALISTIC: ${money(c.goal_realistic.cost_per_result_cents)} per ${noun}${c.goal_realistic.basis ? `, from ${c.goal_realistic.basis.replace(/_/g, " ")}` : ""}. The best the market has shown, above break-even, so at today's price the campaign does not pay for itself even when it goes well. How to close that gap is your call from what the account shows.`
      : null,
    c.expected_cost_per_result_cents
      ? `EXPECTED: ${money(c.expected_cost_per_result_cents)} per ${noun}${c.expected_roas ? ` (${c.expected_roas}x)` : ""}${c.expected_basis ? `, from ${c.expected_basis.replace(/_/g, " ")}` : ""}. What the budget realistically buys at; every volume below is sized on it.`
      : null,
    /**
     * ⚠️ IT IS THE FIGURE AT BUILD AND IT IS LABELLED THAT WAY, BECAUSE IT GOES STALE FIRST. The
     * commitment stores break-even as the STRATEGY computed it, on the margin, price and close rate
     * it had at the time — and those are exactly the numbers an owner comes back to correct. A block
     * that printed it as the current bar would have Blot doing the pay-for-itself arithmetic against
     * the very number the owner had just replaced, and sounding certain about it.
     */
    c.break_even_per_result_cents
      ? `BREAK-EVEN AT BUILD (a side check, never the goal): ${money(c.break_even_per_result_cents)} per ${noun}, on the margin, price and conversion the strategy had then. ⚠️ A MARGIN, PRICE, CLOSE RATE OR ${noun.toUpperCase()} VALUE THE OWNER CORRECTS SUPERSEDES THIS FIGURE — it is then history, and quoting it as the bar is stating a number you know is out of date. Re-derive it (see the step below) and say which inputs you used.`
      : `BREAK-EVEN: not computed — nobody has said what share convert or what one is worth. A number for either is the most valuable thing the owner can still give you.`,
    c.test?.question ? `THE TEST ASKS: ${c.test.question}${c.test.compares ? ` (comparing ${c.test.compares})` : ""}` : null,
    c.test?.results_per_side_expected
      ? `  ${c.test.results_per_side_expected} per side over the window, against the ${c.test.results_to_call || "n"} a side needs before it can be called.`
      : null,
    c.duration_days
      ? `THE WINDOW: ${c.duration_days} days${c.expected_results_over_window ? `, about ${c.expected_results_over_window} ${noun}s expected over it` : ""}${c.goal_results_over_window && c.goal_results_over_window !== c.expected_results_over_window ? `, about ${c.goal_results_over_window} at the goal` : ""}. ⚠️ A BUDGET OR WINDOW CHANGE MOVES THIS AND NOTHING ELSE — cost per ${noun} is a market price and does not fall because someone spent less. Re-derive the volume; leave the goal where it is.`
      : null,
    sizedOn(c.settings, noun, money),
  ];

  /**
   * ⚠️ THE ID IS PRINTED BECAUSE IT IS HOW AN ITEM GETS CLOSED. settle_plan_item takes it, and a
   * model matching on the problem SENTENCE instead would mean repeating 80 characters back
   * verbatim to mark one handled. See planOpenItems.
   *
   * ⚠️ AND IT SAYS OUT LOUD THAT THE ID IS NOT FOR THE OWNER, BECAUSE IT LEAKED. Live on plan
   * 314c9928, 2026-09-25: the owner answered one of the two open questions and Blot wrote back
   * "the one number still outstanding, [open:0], now has real teeth". The reasoning was right and
   * the reference was correct — and the owner was handed an internal array index in the middle of
   * a sentence about their own business. A handle that appears on screen without being named as a
   * handle will be spoken.
   */
  const items = readOpenItems(planData);
  const ID_RULE = "⚠️ THE [fix:N] AND [open:N] TAGS ARE HANDLES FOR settle_plan_item AND NOTHING ELSE. Never write one in a message to the owner — say the thing itself (\"the load time\", \"how long a subscriber stays\"), which is what they would call it. An id in their reply reads as a leaked internal reference, because it is one.";
  const row = (r) => `- [${r.id}] ${r.what}${r.next ? ` → ${r.next}` : ""}`;
  const section = (kind, heading, empty) => {
    const of = items.filter((r) => r.kind === kind);
    const left = of.filter((r) => !r.settled);
    const done = of.filter((r) => r.settled);
    if (!of.length) return;
    if (!lines.includes(ID_RULE)) lines.push("", ID_RULE);
    lines.push("", left.length ? heading : empty);
    lines.push(...left.map(row));
    if (done.length) {
      // ⚠️ SHOWN AS HANDLED, NOT DROPPED. Removing a settled item would leave Blot unable to say
      // "the page you rebuilt is why this is clear now", and the owner rightly expects credit for
      // work they did. It is also what stops the same item being settled twice.
      lines.push(`HANDLED SINCE — do not raise these again, and do not settle them again:`);
      lines.push(...done.map((r) => `- [${r.id}] ${r.what} — ${r.settled.how}`));
    }
  };
  section("fix", `TO FIX BEFORE LAUNCH — what you told them was wrong, in the words they read${isLive ? " (this campaign is already live, so these launched unresolved)" : ""}. Each one that is genuinely dealt with goes through settle_plan_item:`,
    "TO FIX BEFORE LAUNCH: nothing outstanding.");
  section("open", "STILL OPEN — what nobody has answered, and what each would change. An answer from the owner closes one through settle_plan_item:",
    "STILL OPEN: nothing outstanding.");
  return lines.filter((l) => l !== null).join("\n");
}
