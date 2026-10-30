/**
 * How many ads this campaign runs, and where they come from: what the owner provided (pictures
 * to run, references to copy, descriptions), Blot's, or both.
 *
 * The budget decides the count (deriveAdCapacity). The owner's shared ads fill it first. When
 * the two agree the build starts at once; when they don't, one question settles it:
 *   - fewer shared than the budget reads: keep what they shared, or Blot makes the rest
 *     (the angle picker then asks for only the missing ones).
 *   - more shared than it reads: drop one they name, or keep them all.
 * Going over is always allowed and priced in words (feedback_no_hard_blocks). Pure.
 */
import { deriveAdCapacity } from "../angles/adCapacity";
import { ownAdsAnswered, ownAdItems } from "./ownAdsRecord";
import { formatMoney } from "@/lib/utils/money";

/** The ads this budget reads cleanly. Two when nothing has priced a result yet. */
export function budgetAdCount(research) {
  const max = deriveAdCapacity(research)?.max_ads;
  return Number.isInteger(max) && max > 0 ? max : 2;
}

/**
 * The count, said where the ads are first asked about (owner call 2026-10-28): the own-ads
 * question, so the owner knows how many to bring or have made before anything is chosen. More is
 * theirs to run. Counted here, never by the model. Pure.
 */
export function budgetSupportsLine(research) {
  const n = budgetAdCount(research);
  const i = research?.intake || {};
  const budget = i.daily_budget_cents ? `Your ${formatMoney(i.daily_budget_cents, i.currency || "USD")} a day` : "Your budget";
  return `${budget} supports ${n} ad${n === 1 ? "" : "s"} well, so I'd plan on ${n}. You can run more if you want.`;
}

/**
 * @returns {null|{own:number, target:number, slots:number, gap:"under"|"over"|null, open:boolean, needsPicker:boolean}}
 *   null until the owner has answered whether they have ads. `open` is the count question
 *   still waiting; `slots` is how many ads the picker asks for.
 */
export function creativePlan({ ownAds, research }) {
  if (!ownAdsAnswered(ownAds)) return null;
  const own = ownAdItems(ownAds).length;
  const target = budgetAdCount(research);
  const gap = own === 0 || own === target ? null : own < target ? "under" : "over";
  const decision = ownAds?.reconcile?.decision || null;
  // A decision answers the count it was asked about. More images since then is a new count.
  const answered = decision && (decision === "dropped" || ownAds.reconcile.own_count === own);
  const open = Boolean(gap) && !answered;
  const fill = own === 0 || (gap === "under" && answered && decision === "fill");
  return {
    own,
    target,
    slots: fill ? Math.max(1, target - own) : 0,
    gap,
    open,
    needsPicker: !open && fill,
  };
}
