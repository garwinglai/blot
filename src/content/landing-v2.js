export const HERO_V2 = {
  // Line breaks are authored per breakpoint rather than left to text-balance,
  // which evens out widths instead of breaking where the sentence does.
  //
  // `br` marks where a line ENDS after that piece:
  //   "sm" → break on phones only   (rendered as <br className="md:hidden">)
  //   "md" → break from md up       (rendered as <br className="hidden md:block">)
  //   "all" → break at every width  (rendered as <br>)
  // Pieces are joined with a space, so a hidden break just closes back up.
  //
  //   phone   The AI Agent for / running Meta ads
  //   desktop The AI Agent for / running Meta ads
  //
  // ⚠️ 360px is the binding width against 312px usable. The h1 size clamps on
  // viewport width, so re-measure on any copy change.
  headline: [
    { t: "The AI Agent for", br: "all" },
    { t: "running Meta ads" },
  ],
  // Same treatment. The breaks land on the sentence's own joints.
  //
  //   phone   Builds campaigns, analyzes performance, /
  //           and provides agency level recommendations /
  //           at 10x the speed.
  //   desktop Builds campaigns, analyzes performance, and provides /
  //           agency level recommendations at 10x the speed.
  //
  // ⚠️ The phone set only fits because the type steps down to 15px below 380px
  // (see Hero.jsx). At 16px the middle line wraps at 360. Change either and
  // re-measure the other.
  //
  // `accent` puts a piece in plum. Only the two differentiating claims carry it,
  // "agency level" and "10x the speed.", and two is the ceiling.
  //
  // The full stop rides inside the last accented piece because AuthoredLines
  // joins pieces with a space, so a bare "." would render as "10x the speed .".
  subhead: [
    { t: "Builds campaigns, analyzes performance,", br: "sm" },
    { t: "and provides", br: "md" },
    { t: "agency level", accent: true },
    { t: "recommendations", br: "sm" },
    { t: "at" },
    { t: "10x the speed.", accent: true },
  ],
  // ⚠️ Three copies of one label: this, PRICING_V2.cta and CTA.jsx. Change all
  // three together or the page offers two different deals.
  ctaPrimary: "Start for free",
  // The line under the hero chatbox: how long "free" lasts, above the fold.
  //
  // ⚠️ Four places say seven days: this, PRICING_V2.subhead, CTA.jsx's heading
  // and the refund FAQ. Change the number in all of them together.
  //
  // "No card required" is left out on purpose, here, in CTA.jsx and in the refund
  // FAQ. Card-required is the likely next move, so do not add it back.
  trialNote: "7 day free trial",
  marquee: [
    { kind: "ad", src: "/landing/hero/ad-shoes.webp", alt: "Ad Blot generated for a trail running shoe, a plain product shot" },
    {
      kind: "plan",
      id: "plan-shoes",
      intro: "I built this campaign for you",
      rows: [
        { label: "Goal", value: "Sales" },
        { label: "Budget", value: "$50 a day" },
        { label: "Who", value: "Runners, 25 to 40" },
        { label: "Where", value: "Feed and Reels" },
        { label: "Ads", value: "3 to test" },
      ],
    },
    { kind: "ad", src: "/landing/hero/ad-soda.webp", alt: "Ad Blot generated for a prebiotic soda, a can held outdoors" },
    {
      kind: "analysis",
      id: "analysis-soda",
      intro: "I checked how your ads are doing",
      bars: [
        { label: "Views", pct: 82 },
        { label: "Clicks", pct: 46 },
        { label: "Leads", pct: 28 },
      ],
      rows: [
        { label: "Spent", value: "$840" },
        { label: "Cost a lead", value: "$27" },
      ],
      note: "Add new ads. These ones are worn out.",
    },
    { kind: "ad", src: "/landing/hero/ad-gym.webp", alt: "Ad Blot generated for a coached gym, a coach working with a small group" },
    {
      kind: "plan",
      id: "plan-gym",
      intro: "I built this campaign for you",
      rows: [
        { label: "Goal", value: "Leads" },
        { label: "Budget", value: "$40 a day" },
        { label: "Who", value: "Gym goers near you" },
        { label: "Where", value: "Feed and Stories" },
        { label: "Ads", value: "4 to test" },
      ],
    },
    { kind: "ad", src: "/landing/hero/ad-skincare.webp", alt: "Ad Blot generated for a face serum, a customer review over the bottle" },
    {
      kind: "analysis",
      id: "analysis-skincare",
      intro: "I checked how your ads are doing",
      bars: [
        { label: "Views", pct: 71 },
        { label: "Clicks", pct: 58 },
        { label: "Sales", pct: 39 },
      ],
      rows: [
        { label: "Spent", value: "$610" },
        { label: "Cost a sale", value: "$19" },
      ],
      note: "Put more money here. This ad wins.",
    },
    { kind: "ad", src: "/landing/hero/ad-pet.webp", alt: "Ad Blot generated for a washable pet pad, a puppy asleep on it" },
    {
      kind: "plan",
      id: "plan-pet",
      intro: "I built this campaign for you",
      rows: [
        { label: "Goal", value: "Sales" },
        { label: "Budget", value: "$80 a day" },
        { label: "Who", value: "Past buyers" },
        { label: "Where", value: "Feed and Reels" },
        { label: "Ads", value: "3 to test" },
      ],
    },
    { kind: "ad", src: "/landing/hero/ad-fashion.webp", alt: "Ad Blot generated for a linen blazer, worn on a city street" },
    {
      kind: "analysis",
      id: "analysis-fashion",
      intro: "I checked how your ads are doing",
      bars: [
        { label: "Views", pct: 64 },
        { label: "Clicks", pct: 19 },
        { label: "Sales", pct: 11 },
      ],
      note: "Turn this ad off. It costs too much.",
    },
  ],
};

/**
 * The qualification band, directly under the fold. A reader should recognise
 * their own situation in one of three lines.
 */
export const FOR_OWNERS = {
  // "founders" names who the page is for, now that the headline does not.
  //
  // "product and service" is there because a service owner assumes an ads page
  // means ecommerce until told otherwise.
  //
  // "Best for", not "Only for". The band qualifies, it does not bounce.
  title: "Best for product and service founders who:",
  // Three different situations, not wishes: doing it themselves, priced out of
  // an agency, brand new. A line earns its place only if some readers would say
  // "that is not me". The operator already running their own ads leads.
  //
  // No second line under these. The testimonials underneath are the answer.
  //
  // Keep them close in length: they are three columns from md and a ragged set
  // of one-, two- and three-line cells reads as a mistake.
  columns: [
    "Run their own ads and want the time back",
    "Want agency-level campaigns, not agency prices",
    "Are just starting and want to get it right",
  ],
  // The expand control on a clamped quote. The first review is about four times
  // longer than the others, so all three clamp to four lines and start level.
  moreLabel: "Read more",
  lessLabel: "Show less",
  /**
   * ⚠️ The quotes are presented as real customer testimonials and must be real.
   * An ads product inventing ROAS numbers is the worst thing to be caught at.
   *
   * ⚠️ The three faces are generated (scripts/gen-review-faces.mjs) and the
   * people do not exist. Swap real customer photos in at the same paths. Do not
   * reuse these images anywhere as photographs of customers.
   */
  reviews: [
    {
      id: "suncare",
      avatar: "/landing/reviews/suncare.webp",
      role: "Solo founder",
      context: "Organic sun tan lotion",
      quote:
        "A few business friends and I tried to look for an agency to run ads. We actually got rejected from all the agencies because our ad spend was too little. We decided to try Blot. It was slow at first, but after 2 months, we hit 2.5x ROAS. Amazing results and even if we were able to go with an agency, I've heard that it takes a while for ROAS to catch up anyway because the time it takes for the data to learn.",
    },
    {
      id: "skeptic",
      avatar: "/landing/reviews/skeptic.webp",
      role: "Founder",
      // ⚠️ Placeholder context on this and the next review. Replace with what
      // these people actually do before this ships. An invented detail on a real
      // quote is the one part of the card a reader could catch.
      context: "Home fragrance brand",
      quote:
        "I was skeptical at first when seeing an AI that can help run ads. But Blot hits all the sweet spots of running ads. It doesn't have control over my budget and campaigns, but can see everything and provide recommendations. I was looking for an AI that can take over the workflow and Blot was able to do that.",
    },
    {
      id: "agency",
      avatar: "/landing/reviews/agency.webp",
      role: "Agency founder",
      // ⚠️ PLACEHOLDER. See the note above.
      context: "Performance marketing agency",
      quote:
        "We actually reject a large portion of customers because they don't spend enough on advertising for it to make sense. We normally charge a retainer plus a fee on sales earned. Blot is actually a really great alternative for those business owners.",
    },
  ],
};

/**
 * The trust band. It answers the question the "agency level" claim in the fold
 * opens: says who?
 *
 * `visual` names the shape the right-hand column draws for that option. Adding
 * an option means adding a case to AgencyLevelVisual.jsx, not just a string.
 */
export const AGENCY_LEVEL = {
  // Asks the question the reader is holding, not how Blot was built.
  title: "What you can expect from Blot",
  // A claim about knowledge, which the four rows below evidence, not about
  // motives. "agency level" repeats the phrase the hero subhead accents.
  subhead: "Built with the knowledge to provide agency level performance.",
  // ⚠️ Four stages of the relationship, in order: it learns you, builds your
  // voice, keeps current, gets better. Reordering turns a sequence into a
  // feature list.
  //
  // No per-option text. If a row needs words, they go inside its visual, in
  // Blot's voice.
  options: [
    { id: "audits", label: "Audits and learns your brand", visual: "audit" },
    { id: "voice", label: "Builds your buyer profile and brand voice", visual: "voice" },
    { id: "current", label: "Stays up to date with Meta", visual: "current" },
    { id: "improves", label: "Learns and improves over time", visual: "improves" },
  ],
};

// All logos are monochrome simple-icons SVGs filled with the same slate grey
// (#64748b), rendered at one size for a consistent ribbon. Add `size` to a row
// only if a specific glyph needs visual-weight tuning.
export const INTEGRATIONS_V2 = [
  { name: "Meta", icon: "/integrations/svg/meta_greyscale.svg" },
  { name: "Shopify", icon: "/integrations/svg/shopify_greyscale.svg" },
  { name: "Canva", icon: "/integrations/svg/canva_greyscale.svg" },
  { name: "Dropbox", icon: "/integrations/svg/dropbox_greyscale.svg" },
  { name: "Google Drive", icon: "/integrations/svg/googledrive_greyscale.svg" },
];

export const FAQS_V2 = [
  {
    question: "Why not just use Claude, an MCP, or Manus?",
    answer:
      "General agents like Claude, Meta's MCP, or Manus can take actions, but they start fresh every time and aren't built for ads. Blot is:",
    bullets: [
      {
        lead: "Built around your account.",
        text: "It learns your business, holds your campaign history, and gets sharper with every campaign.",
      },
      {
        lead: "Focused on ads.",
        text: "It never drifts off task the way a general assistant does.",
      },
      {
        lead: "One workspace.",
        text: "Your Meta, Shopify, and Canva connected in a single place.",
      },
      {
        lead: "Always watching.",
        text: "It monitors performance and surfaces problems and next moves before you would catch them.",
      },
    ],
    shimmer: { delay: 0, duration: 8 },
  },
  {
    question: "Does Blot use a lot of tokens?",
    answer:
      "No. Blot isn't a 24/7 agent burning usage in the background. You tell it when to run, on a schedule or only when you ask, so it works when there's a reason to and nothing more.",
    pricingLink: true,
    shimmer: { delay: 3.4, duration: 7 },
  },
  {
    question: "Which ad platforms does Blot run?",
    answer:
      "Meta (Facebook and Instagram) today. Google is coming in V2. Blot also connects to Shopify for product and order data, and Canva for assets.",
    shimmer: { delay: 1.8, duration: 7 },
  },
  {
    question: "Does it work for apps, products, and services?",
    // "Yes, but" rather than a flat yes. Image generation needs a subject to
    // photograph, which an app does not have. The analysis side reads the same
    // numbers whatever is being sold. The close-rate line speaks to service
    // businesses running lead campaigns.
    answer:
      "All three, with one honest caveat. Products and services are the best fit, because the ad images Blot generates need something to photograph, and a physical product or a real service has one. Apps and SaaS work too, and the analysis side does not care what you sell: spend, funnel and cost per result read the same either way, and for lead campaigns Blot judges cost per lead against your close rate rather than on its own.",
    shimmer: { delay: 2, duration: 8 },
  },
  {
    question: "Can I get a refund?",
    // ⚠️ {refundPct} and {refundDays} are filled from billing/refundPolicy, never
    // typed. This is the public statement of the policy evaluateRefundEligibility
    // enforces, so the two must not drift.
    //
    // Both conditions are stated because eligibility is usage AND time. Naming
    // only the usage cap would promise refunds months in.
    //
    // Refunds are manual and out-of-policy requests are never hard-blocked, so
    // the answer invites contact past either line instead of saying "you cannot".
    answer:
      "Blot is free for 7 days. If you do subscribe and want your money back, ask within {refundDays} days of the charge with less than {refundPct} of that month's usage spent, and we refund it. Past either line, get in touch anyway and we will look at it.",
    shimmer: { delay: 0, duration: 8 },
  },
];

// Pricing section. Dollar + credit numbers are NOT hardcoded here. The Pricing
// component reads them from creditConfig (PLANS.light, PLANS.pro) so the page can
// never drift from billing. This holds the copy + per-plan use cases only.
export const PRICING_V2 = {
  // No eyebrow. It would repeat the heading word.
  heading: "Pricing",
  subhead: "7 day free trial",
  // The models every plan can use. Not "every model": we route to three per kind.
  models: {
    // `label` is not rendered. PricingCard prints the groups only.
    label: "Access to the following models",
    groups: [
      { kind: "Chat models", names: ["Claude", "GPT-5.2", "Gemini"] },
      { kind: "Image models", names: ["Nano Banana", "Flux", "Seedream"] },
    ],
  },
  // What each plan does, in agency terms: strategy, ads, analysis, watching. The
  // numbers are {ads} and {campaigns}, filled from planCapacity(planId) so they can
  // never drift from billing. Exactly one line per plan carries {ads} (a test pins it).
  //
  // Light names its one campaign up front (owner's call 2026-10-07, replacing the
  // 2026-10-05 call to leave it off). The count tells a buyer which plan fits.
  //
  // ⚠️ No video on either card. Blot makes no video ads today.
  plans: [
    {
      planId: "light",
      features: [
        "Runs one campaign at a time",
        "Fits $25 to $100 a day in ad spend",
        "About {ads} new ads a month",
        "Plans, builds and launches your campaign",
        "Checks it daily and tells you what to change",
        "Basic support",
      ],
    },
    {
      planId: "pro",
      featured: true,
      features: [
        "Runs up to {campaigns} campaigns at a time",
        "Fits $100+ a day in ad spend",
        "About {ads} new ads a month",
        "Plans, builds and launches every campaign",
        "Checks each one daily and tells you what to change",
        "Priority support",
      ],
    },
  ],
  // The pill on the featured card. A test holds it true: the featured plan must
  // quote at least as many ads per dollar as the plan below it.
  featuredBadge: "Best value",
  // One label for both plan cards, the same string the hero and closing CTA render.
  //
  // ⚠️ Change this and change HERO_V2.ctaPrimary and CTA.jsx with it.
  cta: "Start for free",
};
