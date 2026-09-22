/**
 * What the first email Blot ever sends actually says.
 *
 * ⚠️ THE SUBJECT LEADS WITH THEIR NUMBER, NOT WITH WHAT BLOT DID. "We ran an analysis
 * on one of your campaigns" is a product announcement, and this avatar gets twenty of
 * those a week. "Glow Serum is paying $47 per purchase" is about their money, and the
 * number is what makes it worth opening — it raises the question (is that bad? what
 * now?) that only the report can answer.
 *
 * ⚠️ THIS DELIBERATELY BREAKS THE DOORBELL RULE, AND ONLY HERE. A scheduled report
 * email carries no verdict, because a conclusion in an inbox has none of the funnel
 * behind it and nothing there can be approved. That rule is for a recurring report to
 * an owner who already trusts the habit. This is cold first contact with someone who
 * has never seen Blot do anything, so the email has to carry the proof.
 *
 * ⚠️ AN UNFLATTERING NUMBER STILL LEADS. Owner's call, and the right one: a campaign
 * losing money is the most useful thing we could possibly tell them, and softening it
 * into "your report is ready" spends the one email we get on nothing.
 *
 * Money is formatted in the AD ACCOUNT's currency. Every number here came from Meta
 * in that currency, and printing a German advertiser's spend with a dollar sign is the
 * kind of detail that decides whether someone believes the rest.
 */

import { formatMoney } from "@/lib/utils/money";
import { tidyCampaignName } from "@/lib/ads/plan/campaignDisplayName";
import { RESULTS_TO_PRICE_ONE } from "@/lib/ads/business/resultFloors";

/** "Purchase" → "purchases". Crude on purpose: Meta's result labels are all nouns. */
function plural(label) {
  const word = String(label || "result").toLowerCase();
  return word.endsWith("s") ? word : `${word}s`;
}

const money = (cents, currency) => formatMoney(cents, currency, { precision: "whole" });

/**
 * The strongest true thing about this campaign, in one line.
 *
 * A ladder rather than a template: cost per result when the campaign has produced
 * results, the spend and the silence when it has not, and the spend alone when Blot
 * cannot yet count results at all. Every rung is a fact, and none of them pretends
 * to a verdict the data does not support.
 *
 * @param {object} args
 * @param {string} args.campaignName
 * @param {object} args.signal - the persisted `break_even_signal`
 * @param {string} [args.currency]
 * @returns {string}
 */
export function activationSubject({ campaignName, signal = {}, currency = "USD" }) {
  // ⚠️ THE TIDIED NAME. Blot's own convention produces "Blot | Leads | Prospecting |
  // 2026-08", which in a subject line reads as a log entry. Checked against the real
  // rows in the database, which is where this showed up.
  const name = tidyCampaignName(campaignName) || "Your campaign";
  const { spend_cents: spend, results, cpa_cents: cpa, result_label: label } = signal || {};
  const unit = String(label || "result").toLowerCase();

  // ⚠️ A COST PER RESULT NEEDS ENOUGH RESULTS TO BE A RATE. A real row in the database
  // had one lead at $345, and "is paying $345 per lead" claims a price that the next
  // two conversions could halve. `RESULTS_TO_PRICE_ONE` is the product's own floor for
  // this, so below it we report the volume instead — just as true, just as concrete,
  // and arguably harder to read: one lead for $345 is the whole story.
  if (cpa > 0 && results >= RESULTS_TO_PRICE_ONE) {
    return `${name} is paying ${money(cpa, currency)} per ${unit}`;
  }
  if (results > 0 && spend > 0) {
    const noun = results === 1 ? String(label || "result").toLowerCase() : plural(label);
    return `${name}: ${results} ${noun} from ${money(spend, currency)}`;
  }
  if (spend > 0 && results === 0) {
    // The hardest number to receive and the most useful. Say it.
    return `${name} has spent ${money(spend, currency)} with no ${plural(label)} yet`;
  }
  if (spend > 0) {
    return `${name} has spent ${money(spend, currency)} so far`;
  }
  // ok:true means Meta served the campaign, so spend should exist. A last resort
  // rather than a rung anyone should hit.
  return `We took a look at ${name}`;
}

/**
 * One line under the subject. Says who did it and what is waiting, and nothing else —
 * the verdict lives in the subject and the reasoning lives behind the button.
 */
export function activationBody({ campaignName }) {
  const name = (campaignName || "your campaign").trim();
  return `Blot ran a full analysis on ${name} overnight. The read covers what's working, `
    + `what isn't, and what to do about it.`;
}

/**
 * The in-app notification.
 *
 * ⚠️ TITLED FOR SOMEONE ALREADY INSIDE. They are one click from the report, so the
 * headline does not have to earn an open the way the subject does. The verdict goes in
 * the body, which is where the notification list shows it.
 */
export function activationNotification({ campaignName, signal = {}, currency = "USD" }) {
  return {
    title: "We ran an analysis on one of your campaigns",
    body: activationSubject({ campaignName, signal, currency }),
  };
}
