/**
 * Everything the /signup page claims, in one file.
 *
 * ⚠️ THIS FILE MAKES PROMISES TO STRANGERS. It is the first page a visitor sees
 * after deciding to try Blot, and the reader it is written for already runs Meta
 * ads and is actively shopping — so an unbacked number here does not read as
 * marketing, it reads as the tell that this is a toy. Every figure below has to
 * be one someone could ask us to show our work on.
 *
 * ⚠️ THE STATS ARE OUTCOME CLAIMS AND TWO OF THE FOUR ARE ESTIMATES (user call
 * 2026-08-30, after an earlier pass used structural facts instead). Which is
 * which is written against each one below. Before this page carries paid
 * traffic, either back the two estimates with a real cohort or soften them to a
 * range — an owner-operator who already runs ads is the single reader most
 * likely to ask where a ROAS number came from.
 */

export const SIGNUP = {
  /**
   * ⚠️ UNVERIFIED — CONFIRM BEFORE THIS GOES LIVE.
   *
   * The one number on the page that is not derivable from the code, and it is a
   * volume claim about real usage. Count `campaign_plans` before shipping and
   * set it to the truth, or use `headlineFallback`, which claims nothing and
   * costs almost nothing in force.
   */
  headline: "500+ campaigns built on Blot",
  headlineFallback: "Built to run your ads end to end",

  form: {
    /**
     * ⚠️ IT NAMES THE DESTINATION, NOT THE PRICE. "Start for free" is what every
     * CTA on the site says, and by the time somebody reaches this drawer they
     * have already started — they gave an email, confirmed their site, and
     * watched a minute of work. Repeating the opening offer at the closing step
     * makes the whole flow feel like it looped back to the beginning.
     *
     * What is actually one click away is the thing they came for, so it says
     * that. The price is still on the line underneath.
     */
    title: "One click away from automating your Meta ads",
    /**
     * ⚠️ THIS IS NO LONGER AN OFFER, IT IS A COLLECTION. Signup moved to the END
     * of onboarding: by the time someone reads this, Blot has already read their
     * brand and their landing page and is holding the fixes behind this form.
     * "Get a free audit when you sign up" would be promising work they have just
     * finished watching us do, which reads as a form that was not paying
     * attention.
     *
     * THE DEBT THIS COMMENT RECORDED IS PAID. Promised 2026-08-30, shipped
     * 2026-08-31: `trial.js` owns the 7-day clock, `trial_grants` records who has
     * had one (keyed on email with no FK to auth.users, so deleting the account
     * does not reset it), and `spendGate` refuses paid work on day eight across
     * twenty routes. The guard that held this gap open,
     * content/__tests__/signupPromises.test.js, was deleted in the same commit —
     * which is exactly what its own instructions said to do.
     *
     * ⚠️ IT IS NOT A STRIPE TRIAL. There is still no `trial_period_days`, and
     * there should not be while signup takes no card: the trial is ours, enforced
     * by our gate, with no subscription object behind it. If card-at-signup ever
     * ships, THAT is when trial_period_days becomes the right mechanism — and the
     * $0-invoice leaks in the webhook (a full month of credits, plus the referral
     * friend reward) have to be closed in the same change.
     *
     * `subFallback` is for the visitor who reached /signup directly, with no
     * analysis waiting. Promising them their recommendations would be a promise
     * about something that does not exist.
     *
     * ⚠️ "YOUR PAGE RECOMMENDATIONS ARE INSIDE" WAS CUT, AND IT HAD TO BE — IT
     * STOPPED BEING TRUE. The pre-signup flow measures the page now and does not
     * read it (see readLeadPageSpeed), so there is no set of recommendations
     * sitting behind this form waiting to be handed over. The title above carries
     * the reason to continue; this line is the price and nothing else, which is
     * the one job it can still do honestly.
     */
    sub: "7 day free trial.",
    subFallback: "7 day free trial to see everything Blot can do.",
  },

  /**
   * Same four shapes as the reference design, with our own numbers.
   *
   *  - 10x and 10 hrs are ANCHORED, not guessed: the landing page already runs
   *    "10+ hours" against "10 minutes in one chat" (HERO_V2), so these two are
   *    that same claim restated. Change them here and change them there.
   *  - 30% and 80% are ESTIMATES with no cohort behind them yet. See the ⚠️ at
   *    the top of this file before putting spend behind this page.
   */
  stats: [
    { value: "30%", label: "higher ROAS with AI recommendations" },
    { value: "10x", label: "faster from question to live campaign" },
    { value: "80%", label: "faster analysis, insights, and reporting" },
    { value: "10 hrs", label: "saved weekly per account" },
  ],

  /**
   * The rising wall. Three kinds:
   *   ad       — a real image Blot generated, 4:5
   *   analysis — a landing page read, wide, drawn as a wireframe plus a verdict
   *   plan     — a campaign decision, wide
   *
   * ⚠️ THE ADS COME FROM /landing/gallery, NOT /landing/hero. The gallery set is
   * the newer generation and it is visibly better work; it also carries the
   * SERVICE half of the avatar (a barber, a dentist, an HVAC crew) where the
   * hero set is all ecommerce, and half the readers of this page run lead-gen.
   *
   * ⚠️ THE ANALYSIS TILES ARE WIREFRAMES, NOT SCREENSHOTS, and that is not a
   * shortcut. A realistic screenshot of a named brand's page with our verdict
   * stamped on it is a fabricated record of a review that never happened, on the
   * one page where we are asking someone to trust us. An obvious abstraction
   * shows the SHAPE of the output and claims nothing about whose page it was.
   */
  tiles: [
    { kind: "ad", src: "/landing/gallery/bottle-ugc.webp" },
    { kind: "analysis", verdict: "The ad promises free shipping. The page never says it again.", tag: "Message match" },
    { kind: "ad", src: "/landing/gallery/barber-at-work.webp" },
    { kind: "plan", goal: "Sales", budget: "$60 a day", note: "3 ad sets, one audience each" },
    { kind: "ad", src: "/landing/gallery/cookware-demo.webp" },
    { kind: "analysis", verdict: "Price is three scrolls down on a phone. Most buyers never reach it.", tag: "Before scrolling" },
    { kind: "ad", src: "/landing/gallery/dentist-moment.webp" },
    { kind: "ad", src: "/landing/gallery/candle-benefit.webp" },
    { kind: "analysis", verdict: "No answer to the one thing every buyer asks: how long does it last?", tag: "What is missing" },
    { kind: "ad", src: "/landing/gallery/hvac-work.webp" },
    { kind: "ad", src: "/landing/gallery/bedding-in-use.webp" },
    { kind: "plan", goal: "Leads", budget: "$40 a day", note: "Instant form, no landing page" },
    { kind: "ad", src: "/landing/gallery/dogfood-payoff.webp" },
    { kind: "analysis", verdict: "Two different offers above the button. Pick one.", tag: "Message match" },
    { kind: "ad", src: "/landing/gallery/landscape-before-after.webp" },
    { kind: "ad", src: "/landing/gallery/ceramics-in-situ.webp" },
    { kind: "ad", src: "/landing/gallery/yoga-place.webp" },
    { kind: "ad", src: "/landing/gallery/cleaning-before-after.webp" },
  ],
};
