/**
 * The rules and the result, turned into numbers the tracker can draw.
 *
 * Pure math, no I/O, so the shape the UI renders is testable without a database
 * or Stripe. The route gathers the facts; this decides what they mean.
 *
 * TWO different kinds of row, and conflating them would mislead:
 *
 *   Rules    — what you must do to qualify. Ticked when met, counted in "X of 3".
 *   Result   — what your ads actually made back. NOT a rule and NOT counted:
 *              clearing it means you made your money and get no refund, which is
 *              the good outcome. Ticking it green next to three qualification
 *              rules would read as "3 of 4 toward a refund", the opposite.
 *
 * "Use Blot to run, manage, and optimize" is deliberately not scored. It's a
 * judgment settled in the conversation the terms describe, and a progress bar
 * would imply we'd already made it.
 */

import { RUN_DAYS_TARGET, SPEND_FLOOR_MULTIPLE } from "./challengeEligibility";

/**
 * @param {object} facts
 *   campaignsBuilt  — campaign_plans rows created in Blot during the term
 *   activeDays      — distinct days those campaigns actually spent
 *   spendUsd        — total ad spend on them
 *   madeBackUsd     — value those campaigns returned (see the route)
 *   subscriptionUsd — what they paid for the term
 * @returns {{ rules: Array, result: object, rulesMet: number }}
 */
export function summarizeChallengeProgress({
  campaignsBuilt = 0,
  activeDays = 0,
  spendUsd = 0,
  madeBackUsd = 0,
  subscriptionUsd = 0,
} = {}) {
  const spendTarget = subscriptionUsd * SPEND_FLOOR_MULTIPLE;

  const rules = [
    {
      key: "build",
      label: "Build in Blot",
      detail: "At least one campaign",
      current: campaignsBuilt,
      target: 1,
      done: campaignsBuilt >= 1,
    },
    {
      key: "run",
      label: "Run ads",
      unit: "days",
      current: activeDays,
      target: RUN_DAYS_TARGET,
      done: activeDays >= RUN_DAYS_TARGET,
    },
    {
      key: "spend",
      label: "Ad spend",
      money: true,
      current: Math.round(spendUsd),
      target: Math.round(spendTarget),
      done: spendTarget > 0 && spendUsd >= spendTarget,
    },
  ];

  return {
    rules,
    result: {
      key: "result",
      label: "Results",
      money: true,
      current: Math.round(madeBackUsd),
      target: Math.round(subscriptionUsd),
      // "Made it back" — not a qualification, so the UI styles it apart.
      done: subscriptionUsd > 0 && madeBackUsd >= subscriptionUsd,
    },
    rulesMet: rules.filter((r) => r.done).length,
  };
}

/** How full a bar should read, clamped so an overachiever doesn't overflow it. */
export function barPct(current, target) {
  if (!target || target <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((current / target) * 100)));
}
