/**
 * Everything the /signup page claims, in one file.
 *
 * ⚠️ The reader already runs Meta ads and is actively shopping, so every figure
 * here has to be one someone could ask us to show our work on.
 */

export const SIGNUP = {
  /**
   * ⚠️ UNVERIFIED. Confirm before this goes live.
   *
   * A volume claim about real usage that the code cannot derive. Count
   * `campaign_plans` and set it to the truth, or use `headlineFallback`, which
   * claims nothing.
   */
  headline: "500+ campaigns built on Blot",
  headlineFallback: "Built to run your ads end to end",

  form: {
    /**
     * Names the destination, not the price. By this drawer the visitor has
     * already started, so repeating "Start for free" makes the flow feel like it
     * looped back. The price is on the line underneath.
     */
    title: "One click away from automating your Meta ads",
    /**
     * The price and nothing else. Signup comes at the end of onboarding, after
     * Blot has measured their page, so promising an audit or recommendations
     * here would be untrue.
     *
     * ⚠️ The trial is ours, not a Stripe trial. trial.js owns the clock and
     * trial_grants records who has had one. There is no `trial_period_days`
     * while signup takes no card.
     *
     * `subFallback` is for the visitor who reached /signup directly, with no
     * analysis waiting.
     */
    sub: "7 day free trial.",
    subFallback: "7 day free trial to see everything Blot can do.",
  },

  /**
   * Same four shapes as the reference design, with our own numbers.
   *
   * ⚠️ These are outcome claims with no measured cohort behind them. Back them
   * with real data or soften them to a range before this page carries paid
   * traffic.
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
   * The ads come from /landing/gallery, which includes service businesses as
   * well as ecommerce.
   *
   * ⚠️ Analysis tiles are wireframes, not screenshots. A realistic screenshot of a
   * brand's page with our verdict stamped on it would be a fabricated record of
   * a review that never happened.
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
