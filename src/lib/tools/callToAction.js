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
    ask: "That was a general read. Want Blot to read this page again knowing your products, your prices and your customers?",
  },
  ad: {
    subject: "on this ad",
    ask: "That was a general read. Want Blot judging your ads against your actual brand, your offer and what already works for you?",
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
     * ⚠️ "EVERY MORNING" IS A CLAIM WITH CODE BEHIND IT. sync-metrics pulls at
     * 06:00 and monitor-campaign-plans sweeps every live plan at 07:30, notifying
     * when a watch condition trips. Checked before it was written down.
     */
    ask: "That was a general read of one export. Want Blot working from your live Meta numbers every morning instead?",
  },
};

/** "Start for free" everywhere, because that is what the rest of the site calls it. */
export const CTA_BUTTON = "Start for free";
export const CTA_NOTE = "7 day free trial";

/**
 * @param {string} tool                'landing_page' | 'ad' | 'campaign'
 * @param {Array}  findings            the report's findings, counted here
 * @returns {{ headline: string, ask: string, button: string, note: string }}
 */
export function callToAction(tool, findings = []) {
  const entry = ASKS[tool] || ASKS.landing_page;
  const count = Array.isArray(findings) ? findings.length : 0;

  // "1 thing" / "4 things" / "nothing" — the sentence has to read correctly at
  // every count, including the clean bill of health.
  const what = count === 0 ? "nothing" : count === 1 ? "1 thing" : `${count} things`;

  return {
    headline: `Blot found ${what} to fix ${entry.subject}.`,
    ask: entry.ask,
    button: CTA_BUTTON,
    note: CTA_NOTE,
  };
}
