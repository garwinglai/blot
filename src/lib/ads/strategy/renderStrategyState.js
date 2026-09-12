/**
 * What changed under a decision the owner already made.
 *
 * ## ⚠️ THIS BLOCK RENDERS STALENESS AND NOTHING ELSE
 *
 * The temptation is to dump the whole strategy document here — settled objective,
 * agreed awareness, the offer, the buyer thesis. Do not. `renderDiagnosisStateBlock`
 * already renders awareness, the offer and the lead destination into the same tail, and
 * this repo has been bitten repeatedly by two blocks stating one fact in different
 * words: [ONE PICTURE, OR A CAMPAIGN] lost to the beat block for exactly that reason,
 * and the fix was never a third rule, it was giving both sides one source.
 *
 * So the rule here is narrow and load-bearing: render ONLY what no other block can say,
 * which is that a settled decision rests on something that has since moved. If this ever
 * starts describing what the strategy IS rather than what has come loose under it, it
 * has become the second voice it was written to avoid.
 *
 * Returns "" whenever nothing is stale, which is almost every turn.
 */

import { STATUS } from "./strategyShape";

/** Cents to a plain dollar string. No currency symbol guessing — the caller knows. */
function money(cents, currency = "USD") {
  if (!Number.isFinite(cents)) return null;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 2,
    }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)}`;
  }
}

/**
 * The one line for economics that came loose under an offer.
 *
 * ⚠️ IT RENDERS THE STORED PAIR OR IT SAYS NOTHING NUMERIC. A block that asked the model
 * to "tell them the new break-even" without handing it the number is an invitation to
 * invent one, and this is the single number in the product most likely to be repeated
 * back to a bookkeeper.
 */
function economicsLine(field, currency) {
  const d = field?.stale_detail;
  const before = money(d?.break_even_before_cents, currency);
  const after = money(d?.break_even_after_cents, currency);

  if (!before || !after) {
    return "The budget was priced before that was decided, so the cost-per-sale bar on"
      + " screen is out of date. Say plainly that it needs re-checking rather than"
      + " quoting the old number, and do not guess the new one.";
  }

  const lines = [
    `THE MONEY MOVED AND THEY HAVE NOT BEEN TOLD. Break-even was ${before} and is now ${after}.`,
    "They agreed a budget priced WITHOUT this, so the number they are holding is no"
    + " longer true. Say it in ONE line, in these figures, the first time it is relevant"
    + " — not as a correction and not as an apology, just the new bar.",
  ];
  if (d?.now_underwater) {
    lines.push(
      "⚠️ AND THE PROJECTED COST PER SALE IS NOW ABOVE THAT BAR. This campaign loses money"
      + " on every sale as it stands. Say so directly and put the choice to them: a"
      + " smaller offer, a higher price, or spending to buy the first customers on"
      + " purpose. Do not soften it and do not bury it below anything else.",
    );
  }
  return lines.join(" ");
}

/** How each field describes itself when it comes loose. Economics gets the numbers. */
const STALE_LINES = {
  economics: economicsLine,
  /**
   * ⚠️ STALE IS NOT UNKNOWN, AND BLOT READ IT AS UNKNOWN BECAUSE NOTHING EVER SAID THE
   * NUMBER. Live 2026-09-12 the owner named $50/day, agreed an objective, and the very
   * next sentence was "Now let's price it. What's your daily budget?" — settling the
   * objective marks the budget stale, correctly, since what it BUYS has changed. But the
   * number has not changed, and no block in the product ever stated it, so there was
   * nothing for Blot to re-price and it re-asked instead.
   *
   * Naming it here is not the second voice this file warns about: no other block states
   * the budget, and a stale field the owner themselves set is the one case where the
   * VALUE has to travel with the flag.
   */
  budget: (field, currency) => {
    const daily = money(field?.value?.daily_cents, field?.value?.currency || currency);
    return daily
      ? `They already told you the budget: ${daily} a day. It is not in question — what`
        + " CHANGED is what it buys, because the objective moved. Price that number again"
        + " and say what it now buys. ⚠️ DO NOT ASK THEM FOR IT AGAIN."
      : "The daily budget was agreed for a different objective, so what it buys"
        + " has changed. Re-state what this budget now buys before treating it as settled.";
  },
  angles: () => "The angles were written against something that has since changed. They"
    + " may no longer attack what you now believe about this buyer — check them against"
    + " it before building, and say so if any need replacing.",
  scenes: () => "The approved pictures were drawn for angles or an awareness stage that"
    + " have since moved. Do not build on an approval that was given for a different ad.",
  structure: () => "The ad-set structure was decided on numbers that have since changed.",
  lead_destination: () => "Where leads are captured was settled for a different objective.",
};

/**
 * @param {Object|null} doc  the strategy document (real or legacy-projected)
 * @param {Object} [opts]
 * @param {string} [opts.currency] the ad account's billing currency
 * @returns {string} "" when nothing needs another look
 */
export function renderStrategyStateBlock(doc, { currency = "USD" } = {}) {
  const fields = doc?.fields;
  if (!fields || typeof fields !== "object") return "";

  const stale = Object.keys(fields).filter((k) => fields[k]?.status === STATUS.STALE);
  if (!stale.length) return "";

  const lines = [];
  for (const name of stale) {
    const render = STALE_LINES[name];
    if (!render) continue;
    const line = render(fields[name], currency);
    if (line) lines.push(`- ${line}`);
  }
  if (!lines.length) return "";

  return [
    "[SOMETHING MOVED UNDER A DECISION THEY ALREADY MADE]",
    ...lines,
    "Raise it once, in the turn where it matters, then carry on with the beat you are on."
    + " This is not a new topic and it does not get its own message.",
  ].join("\n");
}
