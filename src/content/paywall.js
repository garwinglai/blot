// End-of-onboarding paywall. The last screen before /home, shown whether the
// user filled everything in or skipped all of it.
//
// The one-line explanation of the offer is NOT written here — it's pulled from
// CHALLENGE.widget.body in landing-v2.js, so the pitch on this screen and the
// pitch in the floating widget beside it can never disagree.
//
// Prices and credits are NOT here either. The plan cards read them from
// creditConfig via PriceBlock, the same as the landing page.
export const PAYWALL = {
  // Hardcoded on purpose. There is no real deadline behind this yet.
  urgency: "Offer ends in 1 day",
  heading: "Make your money back, or we refund you.",
  // ONE line under the heading. The heading already makes the promise, so this
  // adds only what it doesn't say: what you have to do, and where the rules are.
  // It used to restate the whole offer, which is why the page read as noisy.
  sub: "Run your ads through Blot. Open the challenge in the corner for the rules.",
  cta: "Start the challenge",
  // Named for what the user gives up, not for what they save. It is the honest
  // description of the choice and the reason the offer works.
  skip: "Continue for free without the challenge",
};
