// End-of-onboarding paywall. The last screen before /home, shown whether the
// user filled everything in or skipped all of it.
//
// ⚠️ THIS SCREEN USED TO SELL THE MONEY-BACK CHALLENGE, AND THAT OFFER IS GONE
// (retired 2026-09-01). The old copy was built around it: an "Limited time
// offer" pill, a heading promising a refund, a CTA reading "Start the challenge"
// and a footnote explaining that only bi-annual plans qualified. All of it has
// been removed rather than softened, because half a retired offer reads worse
// than none of it.
//
// What the screen is now: the account already has a 7-day trial (see
// lib/billing/trial.js), so this is not a wall. It is the first chance to pick a
// plan, and leaving without one is the expected path rather than an escape
// hatch. The copy says so plainly.
//
// Prices and credits are NOT here. The plan cards read them from creditConfig
// via PriceBlock, the same as the landing page.
export const PAYWALL = {
  heading: "Pick a plan whenever you are ready.",
  // ⚠️ NAMES THE TRIAL, BECAUSE THE TRIAL IS WHAT IS ACTUALLY TRUE HERE. Someone
  // reaching this screen has just been given seven days; a page that ignored
  // that and asked for a card would read as a bait and switch.
  sub: "You have a free trial running. Subscribe now if you already know, or carry on and decide later.",
  cta: "Choose this plan",
  // Named for what happens, not for what is given up. Nothing is given up now
  // that the challenge is gone: the trial runs either way.
  skip: "Keep going on my free trial",
};
