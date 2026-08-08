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
  // No countdown here on purpose. The user has just this second created the
  // account, so their 3-day window is essentially full and a clock reading "2d
  // 23h" argues against the urgency rather than for it.
  urgency: "Limited time offer",
  heading: "Make your money back, or we refund you.",
  // ONE line under the heading. The heading already makes the promise, so this
  // adds only what it doesn't say: what you have to do, and where the rules are.
  // It used to restate the whole offer, which is why the page read as noisy.
  sub: "Run your ads through Blot. Open the challenge in the corner for the rules.",
  // Only the bi-annual plan enters the challenge, so the toggle opens there and
  // the buttons change meaning when the reader moves off it. A card still
  // labelled "Start the challenge" on a monthly plan would be a false promise
  // one click from a real charge.
  cta: "Start the challenge",
  ctaPlain: "Choose this plan",
  monthlyNote: "The challenge is on bi-annual plans only.",
  // Named for what the user gives up, not for what they save. It is the honest
  // description of the choice and the reason the offer works.
  skip: "Continue for free without the challenge",
};
