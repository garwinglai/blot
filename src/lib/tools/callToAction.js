/**
 * The ask at the bottom of every free report, on screen and in the email.
 *
 * ⚠️ ONE MODULE BECAUSE THE TWO SURFACES MUST NOT DRIFT. The same person reads
 * the report page and then the email about it, and a different count or a
 * different offer between them reads as two products. The count is derived from
 * the findings array in both places rather than passed in, so it cannot be
 * stated once and go stale.
 *
 * ⚠️ IT NAMES THEIR RESULT FIRST, THEN THE NEXT STEP, AND THAT REPLACED A BLOCK
 * THAT DID NEITHER. The old version opened "This was one read, once" — a
 * headline about what the free tool is NOT, so the first thing anyone read was a
 * limitation — then described Blot in general terms and asked them to "see what
 * Blot finds on your account", which is a browsing verb, not an offer. The
 * strongest argument available was sitting directly above it, unused: Blot had
 * just found four specific things wrong with their page.
 *
 * ⚠️ THE ASK IS THE SAME KIND OF WORK THEY JUST GOT, NOT A DIFFERENT PRODUCT.
 * Somebody who just had one landing page read wants the rest of their landing
 * pages read. Pitching campaign management at them is answering a question they
 * did not ask; the free run already proved the thing they now want more of.
 */

/**
 * ⚠️ EVERY ASK NAMES WHAT THIS READ COULD NOT KNOW. The free run is deliberately
 * context-poor: one page, one ad, or one exported CSV, judged against industry
 * benchmarks by something that has never seen the business. That is honest to
 * say out loud, and it is also the entire argument for signing up — the paid
 * product reads the same things knowing the products, the prices, the brand and
 * the live account, which is the difference between a good general read and a
 * precise one.
 *
 * ⚠️ SAYING "GENERAL READ" IS NOT AN APOLOGY FOR THE FREE TOOL. The work above
 * it has to stand on its own or none of this converts. It is a statement of what
 * changes, which is what makes the next step specific rather than a pitch.
 *
 * ⚠️ EACH ONE IS A QUESTION, AND THAT IS THE WHOLE MECHANISM. A statement of
 * what Blot would do next is something to agree with and scroll past. A question
 * cannot be read without answering it, and the answer to "want it to know your
 * actual prices?" is yes before they have decided anything about signing up.
 *
 * ⚠️ THE QUESTION DOES NOT ALSO SAY "start your free trial". The button under it
 * says that, and the line beside the button says the trial is seven days —
 * putting it in the prose too states one offer three times inside twenty words,
 * which reads as pleading rather than asking.
 */
const ASKS = {
  landing_page: {
    subject: "on this page",
    ask: "Want this page analyzed against your real offer, your prices, and the campaign strategy sending traffic to it?",
  },
  ad: {
    subject: "on this ad",
    ask: "Want every ad you make analyzed against your real offer, your customers and the campaigns already running?",
  },
  campaign: {
    subject: "in this campaign",
    /**
     * ⚠️ THE ONE TOOL WHOSE ASK IS NOT "MORE OF THE SAME", AND DELIBERATELY SO.
     * A page or an ad is a fixed thing that can be read once and stay read. A
     * campaign moves every day, so the honest offer is the live read rather than
     * another snapshot — and the visitor has just exported a CSV by hand to get
     * this one, which is the friction the answer removes.
     *
     * ⚠️ "DAILY" IS A CLAIM WITH CODE BEHIND IT, AND THE CODE MOVED. It used to rest
     * on two crons — sync-metrics at 06:00 and monitor-campaign-plans sweeping every
     * live plan at 07:30 — and BOTH were deleted in the 2026-09 cleanup. What carries
     * the claim now is the Scheduler: the owner creates a daily agent per campaign and
     * `run-campaign-schedules` runs the full read on their own morning, in their own
     * timezone. Still true, and still checked — but it is OPT-IN now, not something
     * that happens to every campaign by default. Do not restore the word "automatic"
     * here without re-reading `services/scheduler/runSchedule.js` first.
     */
    ask: "Want Blot diagnosing your campaigns daily against your actual offer and margins, and telling you what to change?",
  },
};

/**
 * The same sentence under all three reports.
 *
 * ⚠️ IT NAMES THE LIMIT BEFORE THE OFFER DOES, WHICH IS WHAT MAKES THE OFFER
 * CREDIBLE. Every reader of a free AI analysis is already thinking "it doesn't
 * know my business" — saying it first turns their objection into Blot's own
 * observation, and the question underneath becomes the answer to it rather than
 * a pitch arriving out of nowhere.
 *
 * ⚠️ IT IS NOT AN APOLOGY AND MUST NOT READ AS ONE. The work above it stands on
 * its own or none of this converts. "General" is a statement of scope, not a
 * hedge on quality, which is why it says what Blot lacked rather than what Blot
 * might have got wrong.
 */
export const CTA_DISCLAIMER =
  "Disclaimer: this was a general analysis, because Blot doesn't know your business yet.";

/** "Start for free" everywhere, because that is what the rest of the site calls it. */
export const CTA_BUTTON = "Start for free";
export const CTA_NOTE = "7 day free trial";

/**
 * @param {string} tool                'landing_page' | 'ad' | 'campaign'
 * @param {Array}  findings            the report's findings, counted here
 * @returns {{ headline: string, disclaimer: string, ask: string, button: string, note: string }}
 */
export function callToAction(tool, findings = []) {
  const entry = ASKS[tool] || ASKS.landing_page;
  const count = Array.isArray(findings) ? findings.length : 0;

  // "1 thing" / "4 things" / "nothing" — the sentence has to read correctly at
  // every count, including the clean bill of health.
  const what = count === 0 ? "nothing" : count === 1 ? "1 thing" : `${count} things`;

  return {
    headline: `Blot found ${what} to fix ${entry.subject}.`,
    disclaimer: CTA_DISCLAIMER,
    ask: entry.ask,
    button: CTA_BUTTON,
    note: CTA_NOTE,
  };
}
