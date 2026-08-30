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
    title: "Start for free",
    // The lead magnet, kept from the modal this page replaces. It lives here
    // rather than in the proof half because that half is evidence and this is an
    // offer — the thing you get for finishing the form it sits above.
    sub: "Get a free brand and landing page audit the moment you sign up.",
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
