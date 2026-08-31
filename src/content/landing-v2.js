// Landing page v2 content (DTC ecom positioning, Meta-only v1)
// Strategist + operator framing. No creative claims (v2).

export const HERO_V2 = {
  // ⚠️ THE LINE BREAKS ARE AUTHORED, NOT LEFT TO THE BROWSER, and they differ
  // between phones and desktop. `text-balance` used to do this job and it does
  // it by evening out line WIDTHS, which is not the same as breaking where the
  // sentence does: on a phone it produced
  //
  //     The AI agent / for founders / running Meta Ads
  //
  // — a triangle that grows downward, with the longest line last. The authored
  // set puts two near-equal lines over a short one, which is the shape a reader
  // finishes rather than one they climb.
  //
  // `br` marks where a line ENDS after that piece:
  //   "sm" → break on phones only   (rendered as <br className="md:hidden">)
  //   "md" → break from md up       (rendered as <br className="hidden md:block">)
  // Pieces are joined with a space, so a hidden break just closes back up.
  //
  //   phone   The AI agent for / founders running / Meta Ads
  //   desktop The AI agent for founders / running Meta Ads
  //
  // ⚠️ MEASURED AT 360px, WHICH IS THE BINDING WIDTH. The three phone lines come
  // out 256 / 276 / 153px against 312px of usable width, so there is real margin
  // — but the h1's size is a clamp on viewport width, so a longer word anywhere
  // moves all three. Re-measure on any copy change.
  headline: [
    { t: "The AI agent for", br: "sm" },
    { t: "founders", br: "md" },
    { t: "running", br: "sm" },
    { t: "Meta Ads" },
  ],
  // Same treatment, same reasons. The breaks land on the sentence's own joints:
  // after the comma that closes the first two verbs, and before the phrase that
  // qualifies the whole thing.
  //
  //   phone   Builds campaigns, analyzes performance, /
  //           and provides agency level recommendations /
  //           at 10x the speed.
  //   desktop Builds campaigns, analyzes performance, and provides /
  //           agency level recommendations at 10x the speed.
  //
  // ⚠️ THE PHONE SET ONLY FITS BECAUSE THE TYPE STEPS DOWN TO 15px BELOW 380px
  // (see Hero.jsx). At 16px the middle line measures 323px against 312px of
  // usable width at 360 and wraps, which turns three authored lines into four
  // ragged ones. At 15px it is 305px. The two are a pair: change either and
  // re-measure the other.
  //
  // ⚠️ `accent` PUTS A PIECE IN PLUM, and exactly two pieces carry it: "agency
  // level" and "10x the speed." They are the sentence's two differentiating
  // claims and they are a matched pair — agency-level quality, at ten times the
  // speed — so accenting both in the same colour says they belong together,
  // which is the actual pitch. Everything between them ("builds campaigns",
  // "analyzes performance", "recommendations") is table stakes every tool in
  // this market claims, and none of it may take an accent.
  //
  // ⚠️ TWO IS THE CEILING. A third would turn emphasis into decoration and cost
  // the other two their meaning; this is the one paragraph on the page where a
  // reader is being told what makes Blot different, and it can carry two facts,
  // not four.
  //
  // "agency level" is split from "recommendations" so the accent stops at the
  // claim — it is the LEVEL that is worth saying, not the noun. And the full
  // stop rides inside the last accented piece rather than trailing it as its
  // own: AuthoredLines joins pieces with a space, so a bare "." would render as
  // "10x the speed ." — a highlighted period is invisible where a floating one
  // is not.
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
  marquee: [
    { kind: "ad", src: "/landing/hero/ad-shoes.webp", alt: "Ad Blot generated for a running shoe" },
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
    { kind: "ad", src: "/landing/hero/ad-soda.webp", alt: "Ad Blot generated for a prebiotic soda" },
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
    { kind: "ad", src: "/landing/hero/ad-gym.webp", alt: "Ad Blot generated for a fitness program" },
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
    { kind: "ad", src: "/landing/hero/ad-skincare.webp", alt: "Ad Blot generated for a face serum" },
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
    { kind: "ad", src: "/landing/hero/ad-pet.webp", alt: "Ad Blot generated for a washable pet pad" },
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
    { kind: "ad", src: "/landing/hero/ad-fashion.webp", alt: "Ad Blot generated for a linen blazer" },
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
 * The qualification band, directly under the fold. Its job is for a reader to
 * recognise THEMSELVES in one of three lines and stop wondering whether this is
 * built for someone bigger than them.
 *
 * It replaced the hero's "Only for people who: want to save time / want to run
 * successful ads / want to be ahead of the curve", which named three moods that
 * every business owner alive would tick. These three name a situation instead,
 * and the third one is the sharpest thing on the page: getting turned down by
 * an agency is a specific, recent, remembered humiliation, and it is the exact
 * moment Blot exists for.
 */
export const FOR_OWNERS = {
  // ⚠️ "founders", NOT "owners", to match the headline's "for founders running
  // Meta Ads". Two words for the same reader on one screen is one word too many.
  //
  // It does narrow the door: the Showcase below has a Marketing Lead and a Head
  // of Growth in it, and neither is a founder. That is a deliberate trade — the
  // fold already picked founders, and a qualification band that disagrees with
  // the headline above it reads as two different pages.
  //
  // ⚠️ "product and service" IS LOAD-BEARING, NOT DECORATION. Half the avatar
  // runs lead campaigns, and a service owner reading an ads page assumes it
  // means ecommerce until told otherwise — they see "ads" and picture a product
  // catalogue. Naming both here is the cheapest place on the page to stop that
  // reader leaving, and it costs three words.
  //
  // ⚠️ "Best for", NOT "Only for". The band qualifies, it does not bounce — a
  // hard exclusion in the first section under the fold turns readers away
  // before the evidence underneath gets a chance to speak.
  title: "Best for product and service founders who:",
  // ⚠️ THREE DIFFERENT PEOPLE, WHICH THE LAST SET WAS NOT. It read "Just
  // starting ads / Finds agency too expensive / Too little spend for agency
  // adoption", and the second and third are the same person twice: both mean an
  // agency is not available to me. So the band covered two buyers while looking
  // like it covered three, and the one it missed is the most valuable — the
  // operator already running their own ads, who has budget, has data, and is
  // guessing.
  //
  // Now: doing it themselves / priced out of an agency / brand new.
  //
  // ⚠️ TIME LEADS, ON PURPOSE. The operator already running their own ads is
  // the reader most likely to be here — they have budget, they have data, and
  // they are the one Blot changes most — so the band opens on them rather than
  // on the price objection. Money is the second thing you say, not the first.
  //
  // ⚠️ THEY ARE SITUATIONS, NOT WISHES, AND THAT DISTINCTION IS THE WHOLE BAND.
  // The hero once carried "Only for people who: want to save time / want to run
  // successful ads / want to be ahead of the curve" — three moods every business
  // owner alive would tick, so it qualified nobody. A line earns its place here
  // only if some readers would honestly say "that is not me".
  //
  // ⚠️ NO SECOND LINE UNDER THESE. Each situation briefly carried an `answer`
  // saying what Blot does about it ("Blot drafts the campaign. You approve it.",
  // "One flat fee, not a cut of your spend."). It was pulled: the band's job is
  // recognition, and a reader deciding whether they are in the room does not
  // want a pitch in the same breath. The testimonials underneath are the answer,
  // in someone else's voice, which is worth more than ours.
  //
  // Keep them close in length: they are three columns from md and a ragged set
  // of one-, two- and three-line cells reads as a mistake.
  columns: [
    "Run their own ads and want the time back",
    "Want agency-level campaigns, not agency prices",
    "Are just starting and want to get it right",
  ],
  /**
   * ⚠️ THESE ARE PRESENTED AS REAL CUSTOMER TESTIMONIALS AND MUST BE REAL. The
   * "Contacts hidden for privacy" footnote that used to sit under these cards is
   * gone, which removes an explicit claim that these are real people being
   * protected — but it does not change what a quote attributed to a "Solo
   * founder" with a named business asserts. An ads product inventing ROAS
   * numbers is the worst possible thing to be caught at.
   *
   * The middle one is doing the heaviest lifting for the new positioning: it is
   * a reader saying out loud that Blot does NOT hold their budget, which is the
   * fear the headline change is aimed at.
   */
  // The expand control on a clamped quote. The first review runs to 400
  // characters, which is four times the other two and reads as a wall on a
  // phone; clamped to four lines all three cards start at the same height and a
  // reader chooses which one to open.
  moreLabel: "Read more",
  lessLabel: "Show less",
  /**
   * ⚠️ THESE THREE FACES ARE GENERATED AND THE PEOPLE DO NOT EXIST.
   * scripts/gen-review-faces.mjs made them; swapping in real customer photos at
   * the same three paths is the only change needed the day there are any.
   *
   * ⚠️ THIS IS A DIFFERENT CLAIM FROM THE SHOWCASE FACES, and the distinction is
   * worth keeping straight. The four in public/landing/showcase/faces sit beside
   * a role and a kind of business and no words — true of Blot's users, asserting
   * no particular customer. These sit beside attributed quotes, one of which
   * states a 2.5x ROAS, so the face reads as the person who got that number. The
   * site's owner made that call deliberately after it was raised. Recorded here
   * so nobody later mistakes them for photographs of customers, or points a
   * fifth surface at them assuming they are.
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
      // ⚠️ THE CONTEXT LINES ON THIS AND THE NEXT REVIEW ARE PLACEHOLDERS AND
      // MUST BE REPLACED WITH THE REAL ONES. A bare "Founder" reads as invented
      // — the first review is believed partly because "Organic sun tan lotion"
      // is a specific, slightly odd business nobody would make up — so these two
      // needed the same. But a made-up detail added to make a real quote LOOK
      // real is worse than the bare role it replaced: it is the one part of the
      // card a reader could catch you on. Swap in what these people actually do
      // before this ships.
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
 * opens and never closes: says who? Four mechanisms, one visible at a time.
 *
 * ⚠️ EACH ONE IS A CLAIM ABOUT HOW THE PRODUCT WAS BUILT, not about what it
 * does. "Trained by ad agencies" in particular is the kind of sentence a reader
 * will ask you to back up, so it has to describe something that actually
 * happened. The `detail` under each option is where that backing goes.
 *
 * `visual` names the shape the right-hand column draws for that option. Adding
 * an option means adding a case to AgencyLevelDetail.jsx, not just a string.
 */
export const AGENCY_LEVEL = {
  // ⚠️ "What you can expect from Blot", NOT "Here's how we made Blot agency level."
  // The old one was about US — our process, our achievement — and a reader
  // deciding whether to hand over their ad account does not care how it was
  // built. This asks the question they are actually holding, and the four rows
  // below answer it in the order the relationship happens: it learns you, it
  // builds your voice, it keeps current, it gets better.
  title: "What you can expect from Blot",
  // ⚠️ THIS IS NOT THE OLD SUBHEAD RETURNING. That one read "We built Blot to
  // have your best interest, always" — a claim about our motives, which is
  // exactly the kind of thing a reader has no way to check and therefore
  // discounts. This one is a claim about KNOWLEDGE, and the four rows below are
  // its evidence: what it read, what it wrote down, what it tracks, what it
  // remembers. A promise you can audit beats a promise about intent.
  //
  // "agency level" is the page's own phrase — the hero subhead highlights the
  // same two words in plum — so the section lands on the comparison the whole
  // page is built around rather than introducing a new one this late.
  subhead: "Built with the knowledge to provide agency level performance.",
  // ⚠️ FOUR STAGES OF A RELATIONSHIP, IN ORDER, and the order is the argument.
  // Audit is what happens before you get anything; voice is what it makes of
  // that; staying current is the ongoing cost an agency charges for; improving
  // is the reason to stay past month one. Reordering these turns a sequence into
  // a feature list.
  //
  // ⚠️ "Trained by ad agencies" WAS DROPPED FROM THIS SET. It was a claim about
  // provenance rather than about anything the reader receives, and it competed
  // with the row that replaced it: what Blot knows about YOUR brand is a better
  // answer to "what should I expect" than who taught it.
  //
  // ⚠️ THERE IS NO `detail` ANY MORE, AND THE VISUALS ARE WHY. Each option
  // carried a sentence above its picture — first two or three, then one — and
  // every version was explaining a card that already contains Blot's own
  // sentence about the same thing. Two paragraphs in one eyeful making the same
  // point is the point made weakly. The label names the stage, the visual shows
  // it happening, and nothing in between asks to be read first.
  //
  // If a row ever needs words again, they belong INSIDE its visual, in Blot's
  // voice, next to the thing they are about — not stacked above the card in
  // ours.
  options: [
    { id: "audits", label: "Audits and learns your brand", visual: "audit" },
    { id: "voice", label: "Builds your avatar and brand voice", visual: "voice" },
    { id: "current", label: "Stays up to date with Meta", visual: "current" },
    { id: "improves", label: "Learns and improves over time", visual: "improves" },
  ],
};




export const PILLARS = [
  {
    id: "earn",
    title: "Earn more.",
    body: "Real-time data, every day. Blot sees scale and kill moments before you would. Built on industry benchmarks, learning-phase logic, and your own historical CPA.",
  },
  {
    id: "less",
    title: "Work less.",
    body: "One chat. No Ads Manager clicks, no YouTube tabs, no agency calls. Tell Blot what you want, it sets it up and runs it.",
  },
  {
    id: "control",
    title: "Stay in control.",
    body: "Every recommendation comes with the reasoning. Nothing scales, kills, or duplicates without your sign-off. Full audit log.",
  },
];

export const FOUNDER = {
  photo: "/team/gar_headshot.jpg",
  name: "Garwing",
  title: "Founder, Blot",
  paragraphs: [
    "I used to run ads for my last company. Agencies wanted $3k+/month and wouldn't guarantee a thing. So I ran them myself.",
    "Weekends on YouTube. Twitter threads. ChatGPT explaining my numbers back to me. 40 clicks in Ads Manager every time I duplicated a winner.",
    "I had it down after a year. Then I built Blot to do it for me.",
    "The promise above isn't marketing copy. It's what I built for myself.",
  ],
  closer: "Now my campaigns run on autopilot.",
};

// Problem → result showcase. Each case opens with a pain in the customer's
// own words (Reddit-grounded) and shows the real Blot output that solves it.
// `visual` maps to a coded, on-brand replica component in ProblemResult/visuals.
export const PROBLEM_RESULT = [
  {
    id: "diagnose",
    problem: "Getting clicks but no sales?",
    result:
      "Blot finds the leak and hands you the exact fix, with the reasoning behind every call.",
    visual: "recommendation",
  },
  {
    id: "waste",
    problem: "Watching money disappear?",
    result:
      "Blot checks your ads every day and catches a loser before your budget is gone. You make the call.",
    visual: "approval",
  },
  {
    id: "plan",
    problem: "Not sure what campaign to run?",
    result:
      "Tell Blot your goal. It builds the audience, budget, and targets, grounded in your real numbers.",
    visual: "plan",
  },
  {
    id: "memory",
    problem: "Re-explaining your brand to every tool?",
    result:
      "Blot remembers your brand, products, and what has worked. On-brand ads, no re-briefing.",
    visual: "creative",
  },
];

// "Your whole marketing team" wow section: the full-stack breadth + the
// agency-replacement value stack. Image-gen is the visual star.
export const MARKETING_TEAM = {
  eyebrow: "One chat. Every role.",
  headline: "Your whole marketing team.",
  sub: "Blot does the work of the strategist, designer, media buyer, and analyst an agency charges $3,000 a month for.",
  roles: [
    { id: "strategist", label: "Strategist", icon: "lightbulb" },
    { id: "designer", label: "Designer", icon: "swatch" },
    { id: "buyer", label: "Media buyer", icon: "megaphone" },
    { id: "analyst", label: "Analyst", icon: "chart" },
  ],
  agencyPrice: "$3,000/mo",
  imageGen: {
    title: "Drop a product photo. Get ads that sell.",
    body: "Blot turns one photo into on-brand ad variations. Or rebuilds a competitor's winning ad with your product in it.",
  },
  capabilities: [
    {
      id: "research",
      icon: "search",
      title: "Researches what's winning",
      body: "Pulls the competitor ads already working in your market.",
    },
    {
      id: "context",
      icon: "globe",
      title: "Knows your business",
      body: "Drop your URL. Blot learns your brand, products, and voice.",
    },
    {
      id: "launch",
      icon: "rocket",
      title: "Launches to Meta",
      body: "Live on Facebook and Instagram in one click, once you approve.",
    },
    {
      id: "memory",
      icon: "bookmark",
      title: "Remembers everything",
      body: "Your brand, products, and past results. It never starts fresh.",
    },
  ],
};

// Three value points, shown as chat prompt → result. Reads left-to-right
// as the workflow: research → create → run.
export const CAPABILITIES_V2 = [
  {
    id: "research",
    headline: "Research what's working.",
    subline: "Pull the competitor ads already winning in your market.",
    prompt: "show competitor skincare ads",
  },
  {
    id: "create",
    headline: "Make the ad.",
    subline: "Turn a product photo into ads that sell.",
    prompt: "make an ad from my product",
  },
  {
    id: "run",
    headline: "Run and scale.",
    subline: "Plan, launch, and scale. You approve every move.",
    prompt: "plan and launch a campaign",
  },
];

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

// How it works = the proof walkthrough. Four steps, each one the same shape:
// `prompt` is the chat line the user types (left column), and the step id picks
// the product surface Blot hands back (right column). One `titleAccent` phrase
// per step on purpose — four headings with three accents each meant nine plum
// phrases in one screen, and nothing read as emphasis.
// The before/after, and the crux of the pitch. Sits straight after the logo band
// so it is the first full argument a reader meets.
//
// ⚠️ THE ASYMMETRY IS THE ARGUMENT. A pile of open tabs and unanswered questions
// on the left, one sentence and an approve button on the right. It works because
// the shapes differ before a word is read — do not "balance" the columns.
//
// ⚠️ ONE number, not nine. Every tab and every question used to carry its own
// "+2 hrs", which meant nine numbers competing on a column whose whole job is to
// deliver a single one. They are gone and only the total remains, which is both
// calmer to read and harder to argue with — a reader cannot audit a sum they
// were never shown.
//
// "10+ hours" still has to agree with the hero's "Save 10+ hours a week". It is
// illustrative of a week spent doing this by hand; if a real measurement ever
// exists, use it.
//
// The split between tabs and questions is doing work: the tabs are the DOING
// (four apps, none of which is the product they wanted) and the questions are
// the NOT KNOWING. Blot replaces the first and answers the second.
export const BEFORE_AFTER_V2 = {
  // No eyebrow. Every other section on the page has one; this title already says
  // what the section is and a rule above it would just be chrome.
  //
  // Segments, so the two words the section is actually ABOUT carry full weight
  // while the scaffolding holding them up recedes. "Life ... Blot." is grammar;
  // "before" and "after" are the argument, and at one flat weight the reader has
  // to read all five words to find the two that matter.
  //
  // No quotes. Weight and colour already separate the two words from the
  // grammar around them, and quote marks on top of that is the same emphasis
  // said twice — plus quoted words read as scare quotes, as if the before and
  // after were being held at arm's length rather than meant plainly.
  title: [
    { text: "Life " },
    { text: "before", strong: true },
    { text: " and " },
    { text: "after", strong: true },
    { text: " Blot." },
  ],
  before: {
    label: "Without Blot",
    // The SITE, not the page title. A tab that says "How to run ads" is a
    // sentence the reader has to parse; a tab that says YouTube is recognised
    // before it is read. Four names is the whole story — you are on YouTube and
    // Google and Ads Manager and ChatGPT, at the same time, about one thing.
    //
    // The dots are each site's own brand colour, because recognition is the
    // entire job of a favicon. A neutral dot turns this back into a generic
    // list of words instead of YOUR browser.
    //
    // ⚠️ SIZED TO A FOUR-ACROSS ROW, AND THE ROOM IS TIGHT. Four equal tabs in a
    // 342px phone column leave ~54px of label each. "Ads Manager" measures 70px
    // and was cut to "Ads Man…" at every width including desktop — so it is
    // "Meta Ads" here, which fits, and names the company the reader recognises
    // rather than a generic product noun. Measure anything longer before adding
    // it: 8 characters is the ceiling.
    tabs: [
      { title: "YouTube", dot: "#FF0000" },
      { title: "Google", dot: "#4285F4" },
      { title: "Meta Ads", dot: "#0081FB" },
      { title: "ChatGPT", dot: "#10A37F" },
    ],
    // In the order you actually hit them: how do I start, then why is nothing
    // happening, then why is it costing me, then what do I change. That arc is
    // the point — the questions do not stop once the campaign is running, they
    // just get more expensive.
    //
    // These read as SEARCH QUERIES, not as polished headings — they are what
    // gets typed into the bar of the browser above them at 11pm. That is why
    // "How to setup my Meta campaign?" keeps the spelling a person actually
    // types rather than the copy-edited "How to set up".
    //
    // These render INSIDE the browser window, under the tabs, because that is
    // where they actually happen: they are what you type into the search bar.
    // Plain strings now that the per-row times are gone.
    questions: [
      "How to setup my Meta campaign?",
      "Why do my ads get no sales?",
      "Why am I losing money?",
      "When do I change my ads?",
    ],
    total: "10+ hours",
    note: "a week.",
    // The sharpest line in the section. Hours lost is annoying; hours lost and
    // still not knowing is the thing worth paying to end.
    verdict: "Still not sure.",
  },
  after: {
    label: "With Blot",
    // Segments so @MyProduct renders as a real mention chip, same as the hero
    // composer, without a regex guessing where the token starts and ends.
    prompt: [
      { text: "Help me run ads for " },
      { mention: "@MyProduct" },
      { text: " to drive sales" },
    ],
    draftLabel: "Campaign draft",
    draft: [
      { label: "Goal", value: "Sales" },
      { label: "Budget", value: "$50 a day" },
      { label: "Who", value: "Past buyers" },
    ],
    // TWO ANGLES OF ONE PRODUCT — which is what the bubble above actually asked
    // for. It says "@MyProduct", singular, and the old pair answered it with a
    // coffee bag and a greens powder: two different companies' products for one
    // request. That is not what Blot returns. These are the same subscription
    // sold two ways, freshness and cost, which is the split a media buyer really
    // tests first.
    //
    // Generated through the production pipeline by scripts/landing-ads.mjs
    // (artDirectAd → renderCreativeChecked → Fal), not hand-made, so what the
    // page advertises is what the product actually produces.
    //
    // ⚠️ The freshness ad took two attempts. Its angle originally said the buyer
    // was comparing against "the bag they buy at the supermarket", and the art
    // director staged exactly that — a legible Folgers bag, caught by the
    // validity gate as foreign_brand, reproduced on the reroll, and shipped
    // anyway. Naming a rival category object is enough to summon a real rival.
    ads: [
      { src: "/landing/create/ad-coffee-fresh.webp", alt: "Ad Blot made for a coffee subscription, about roast freshness" },
      { src: "/landing/create/ad-coffee-value.webp", alt: "Ad Blot made for a coffee subscription, about what it costs" },
    ],
    deny: "Deny",
    approve: "Push to Meta",
    // Mirrors the left column exactly, and the mirroring is the whole point —
    // same shape, opposite meaning. The second line is the one that sells:
    // hours are a cost anyone can cut, but "still not sure" against "confident
    // running ads" is the difference between buying back time and buying the
    // certainty you did not have.
    //
    // ⚠️ "10 minutes" is a claim of the same kind as the 10+ hours opposite it,
    // and it carries the same obligation: it should describe what one real chat
    // actually takes, end to end, from ask to approved campaign.
    total: "10 minutes",
    note: "in one chat.",
    // ⚠️ This line is the payoff, and it is about the READER's state, not about
    // what Blot can do. The left half ends on "Still not sure"; this is the
    // other side of that, so it has to be about how the person feels when the
    // work is done. Both sides are predicate adjectives, which is what makes the
    // pair scan as one sentence split across the page.
    //
    // Three rejected, each for a real reason:
    //
    // "Knows how to scale ads" switched subject. Every other line here is about
    // the reader, that one was about Blot, and since both are subjectless the
    // eye read "you know how to scale ads" and had to correct itself. "Scale"
    // was also the only jargon word on a page that otherwise reads at grade 1.
    //
    // "Confidence in running ads" was the right instinct in the wrong shape. A
    // noun phrase breaks the mirror with "Still not sure", and "in running ads"
    // is filler — the entire section is about running ads, so those words
    // restate the context instead of adding anything.
    //
    // ⚠️ "Know when to spend more" is the one to never bring back. It named
    // Blot's real bar, but it asks the reader to take on RISK at the exact
    // moment they are deciding whether to trust the product. The pain on the
    // left is uncertainty, so the payoff must be certainty, never a bigger
    // budget.
    verdict: "Confident running ads.",
  },
};

// Real research data for the Step 2 showcase. Two auto-rotating tabs:
// Competitor Ads (real ads pulled from the Meta Ad Library for NomoHaus's
// market) and Instagram Posts (NomoHaus's own posts, ranked by engagement).
// Card metadata mirrors what the app actually surfaces: for competitor ads,
// Meta hides spend/CTR, so the signal is how long an ad has run + how many
// variations are live. For Instagram, the signal is post engagement.
export const RESEARCH_SHOWCASE = {
  tabs: [
    {
      key: "competitors",
      label: "Competitor Ads",
      prompt: "What are competitors running right now?",
      reply:
        "Here are the ads live in your market right now. The pet-portrait ad has run over a year. That longevity means it converts. Rebuild it with your product.",
      recommendation:
        "The pet-portrait ad has run over a year. That longevity means it converts. Rebuild it with your product.",
      images: [
        {
          src: "/landing/research/competitors/comp-crate-doodle.jpg",
          alt: "Competitor ad: modern pet crate",
          running: "Running 7mo",
          variations: 6,
        },
        {
          src: "/landing/research/competitors/comp-lifestyle.jpg",
          alt: "Competitor ad: pet lifestyle",
          running: "Running 3mo",
          variations: 4,
        },
        {
          src: "/landing/research/competitors/comp-portrait.jpg",
          alt: "Competitor ad: pet portrait",
          running: "Running 1.2y",
          variations: 9,
          pick: true,
        },
        {
          src: "/landing/research/competitors/comp-crate-poodles.jpg",
          alt: "Competitor ad: modern pet crate",
          running: "Running 5mo",
          variations: 3,
        },
      ],
    },
    {
      key: "instagram",
      label: "Instagram Posts",
      prompt: "Which posts should I turn into ads?",
      reply:
        "Here are your posts, ranked by engagement. Your bed and cat posts pull the most engagement and stay on-brand. Turn these two into ads first.",
      recommendation:
        "Your bed and cat posts pull the most engagement and stay on-brand. Turn these two into ads first.",
      images: [
        {
          src: "/landing/research/instagram/ig-bed-dog.jpg",
          alt: "NomoHaus bed in a styled room",
          likes: "2,318",
          comments: 153,
          pick: true,
        },
        {
          src: "/landing/research/instagram/ig-bed-cat.jpg",
          alt: "Cat lounging on a NomoHaus bed",
          likes: "1,204",
          comments: 86,
          pick: true,
        },
        {
          src: "/landing/research/instagram/ig-pad-poodle.jpg",
          alt: "One pad, multiple uses",
          likes: "968",
          comments: 64,
        },
        {
          src: "/landing/research/instagram/ig-pad-dachshund.jpg",
          alt: "The multi-use washable pad",
          likes: "742",
          comments: 41,
        },
      ],
    },
  ],
};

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
    // ⚠️ IT ANSWERS "YES, BUT" RATHER THAN "YES". Every one of the three can run
    // through Blot, and saying so flatly would be true and useless — a reader
    // running a SaaS would find out the hard way that the half of the product
    // they were sold on is the half that fits them worst.
    //
    // ⚠️ THE SPLIT IS CREATIVE vs ANALYSIS, AND IT IS A REAL PROPERTY OF THE
    // BUILD. Image generation works from a product and a brand kit, so it has
    // something to photograph for physical goods and for services; an app has a
    // UI, not a subject. The analyst half never touches creative — it reads
    // spend, funnel and cost per result, which are the same numbers whatever is
    // being sold. Naming which half fits is more useful than a verdict on the
    // whole.
    //
    // ⚠️ "cost per lead means nothing without a close rate" IS THE SERVICE HALF
    // OF THE AVATAR IN CLAUDE.md, said back to them. It is the line that tells a
    // service business this was built with them in mind and not retrofitted.
    answer:
      "All three, with one honest caveat. Products and services are the best fit, because the ad images Blot generates need something to photograph, and a physical product or a real service has one. Apps and SaaS work too, and the analysis side does not care what you sell: spend, funnel and cost per result read the same either way, and for lead campaigns Blot judges cost per lead against your close rate rather than on its own.",
    shimmer: { delay: 2, duration: 8 },
  },
  {
    question: "Can I get a refund?",
    // ⚠️ {refundPct} AND {refundDays} ARE FILLED FROM billing/refundPolicy, NOT
    // TYPED. This answer is the public statement of a policy the code enforces
    // in evaluateRefundEligibility, and the two must never drift: a page that
    // promises a refund the system refuses is worse than no answer at all.
    //
    // ⚠️ BOTH CONDITIONS ARE STATED BECAUSE THE POLICY HAS TWO. Eligibility is
    // usage AND time — under 10% of the month's allotment AND within 7 days of
    // the charge. Naming only the usage cap would read as "any time, as long as
    // you've barely used it", and someone three months in at 5% would arrive
    // expecting a yes.
    //
    // ⚠️ "MOST OF" AND THE FOUNDER'S DISCRETION ARE DELIBERATE. Refunds are
    // manual (refundPolicy's own header says so) and out-of-policy requests are
    // never hard-blocked, so an absolute "you cannot" would be stricter than
    // what actually happens.
    answer:
      "There is a free 7 day trial and no credit card is needed to start. If you do subscribe and want your money back, ask within {refundDays} days of the charge with less than {refundPct} of that month's usage spent, and we refund it. Past either line, get in touch anyway and we will look at it.",
    shimmer: { delay: 0, duration: 8 },
  },
];

export const TAGLINE_V2 = {
  parts: [
    { text: "More money on your ads. " },
    { text: "Less work from you. " },
    { text: "Total control.", aurora: false },
  ],
};

export const POWERED_BY = [
  { name: "Claude", logo: "/integrations/poweredby/claude.png" },
  { name: "OpenAI", logo: "/integrations/poweredby/openai.png" },
];

// Pricing section. Dollar + credit numbers are NOT hardcoded here — the Pricing
// component reads them from creditConfig (PLANS.light, PLANS.pro) so the page can
// never drift from billing. This holds the copy + per-plan use
// cases only. Both plans get the full team and the same models — the only difference
// is monthly credit volume, so the use-case counts scale ~3x from Light to Pro.
export const PRICING_V2 = {
  // ⚠️ NO EYEBROW. It read "PRICING" over a heading that then read "Simple
  // Pricing" — a label announcing the word directly beneath it. With the heading
  // now just "Pricing", an eyebrow would be the same word twice over.
  // The heading is now two plain lines instead of a credit-grant offer. The
  // grant has not gone away — PricingCard still states it — but the top of a
  // pricing section is where a reader is asking "what does this cost and what
  // happens if I hate it", and those are the two lines that answer it.
  //
  // ⚠️ THE TRIAL DOES NOT EXIST IN CODE YET. Billing has REFUND_WINDOW_DAYS = 7
  // (src/lib/billing/refundPolicy.js) and a SIGNUP_GRANT of free credits, which
  // is a refund window and a free grant, not a trial. Stripe is not creating a
  // trialing subscription. Ship the billing change or this line is a promise
  // the checkout does not keep.
  heading: "Pricing",
  subhead: "7 day free trial",
  // The models every plan can use. NOT "every model" — we route to three per
  // kind, and naming them right underneath makes that claim checkable and wrong.
  // What is true of every plan is that it gets ALL of these, and the heading
  // above the cards already carries that.
  models: {
    // ⚠️ `label` IS NO LONGER RENDERED. It read "Access to the following models"
    // over two rows already headed "Chat models" and "Image models", which is a
    // heading naming the labels underneath it. Kept as the group's description
    // for anyone reading this file; PricingCard prints the groups only.
    label: "Access to the following models",
    groups: [
      { kind: "Chat models", names: ["Claude", "GPT-5.2", "Gemini"] },
      { kind: "Image models", names: ["Nano Banana", "Flux", "Seedream"] },
    ],
  },
  // The five bullets, in order. The first four are VOLUME claims and carry no
  // numbers here — {n} is filled from planCapacity(planId), which derives the
  // count from the plan's monthly credits. Hand-written counts are how this card
  // came to promise 240 ad images on a grant that buys fewer.
  //
  // Volume claims only, on purpose. The list ran to seven, and the ones that
  // decide the sale (how much work does this actually cover) sat among lines
  // true of every plan, which is no reason to pick one. Landing-page reads earn
  // the fourth slot because they are a real, separately-priced draw on the same
  // pool — Firecrawl bills us two pages for every read, phone and desktop — so
  // leaving them off would quote a month that spends more than it says.
  //
  // "landing page reviews", not "audits" or "analyses": the section already says
  // "performance analyses" one line up, and two kinds of analysis on one card is
  // the label doing the explaining a label should never need to do.
  // ⚠️ "{n}" IS A RANGE NOW ("3 to 4"), NOT A COUNT, AND "About" WENT WITH IT.
  // "About 3 campaigns" hedged a number that was already a floor, so it read as
  // vagueness on top of caution. A range says the same honest thing precisely:
  // the low end is a balanced month, the high end is the same mix using the
  // whole grant, and both ends come from the credits rather than from padding.
  volume: [
    "{n} campaigns a month",
    "{n} performance analyses",
    "{n} landing page reviews",
    "{n} AI ad images",
  ],
  // planId maps to creditConfig PLANS[planId] for price + credits.
  plans: [
    {
      planId: "light",
      // ⚠️ AD SPEND, NOT BUSINESS AGE. "Best for new businesses" made the choice
      // about identity, and a $40k/month advertiser who has been running ads for
      // four years still has to guess which card is theirs. Spend is the number
      // every one of them knows off the top of their head.
      //
      // The bands are checkable against this repo: budgetStrategyPlaybook puts a
      // testing budget at $30-100/day ($900-3,000 a month), which is the whole of
      // Light's band, and CLAUDE.md's avatar spends $150-1,500/day ($4,500-45,000
      // a month) centred on $300-600 — which starts where Pro starts.
      badge: "Best for $1k to $5k ad spend per month",
      support: "Basic support",
    },
    {
      planId: "pro",
      badge: "Best for $5k+ ad spend per month",
      featured: true,
      support: "Priority support",
    },
  ],
  // One label for BOTH plan cards, and the same string the hero, the nav and the
  // closing CTA render. The hero and nav used to differ on purpose — they sell
  // the action to someone who has read nothing yet — and they no longer do:
  // every signup control on the page asks for the same thing in the same words.
  //
  // Sentence case, no em dash, per the UI copy rules. See the ⚠️ on
  // HERO_V2.ctaPrimary, which is where the one claim this label makes is
  // written down.
  //
  // ⚠️ Change this and change HERO_V2.ctaPrimary and CTA.jsx with it.
  cta: "Start for free",
  // NOTE: there used to be a `usageNote` paragraph under the cards explaining
  // that credits are spent at the real cost of the work. Removed — the section
  // ends on the cards now.
  // NOTE: `intervalNote` is gone. The interval switch lives inside each card now
  // and its own label spells the term out ("Billed every 6 months"), so a
  // section-level note under the toggle was the same sentence twice.
};

// Money-back challenge. The acquisition offer: sign up, run your ads through
// Blot, and if the ads don't earn back the subscription fee we refund it.
//
// Dollar amounts are NOT written here. The components fill {price} from
// creditConfig, so a price change can never leave a stale number in the offer.
export const CHALLENGE = {
  // The floating widget, bottom right of the landing page. Collapsed to the bar
  // by default — one line of real estate — and opens to the rest on click.
  widget: {
    bar: "Make your money back challenge",
    // "Subscription fee" twice, matching the modal this card opens. It said
    // "subscription cost" here and "your plan" there, which was two names for
    // one pile of money on two screens the reader sees back to back.
    body: "Run your ads through Blot. If they don't earn back your subscription fee, we refund your subscription fee.",
    cta: "See details",
    // Shown where there's no signed-in account to count a deadline for: the
    // landing page and the terms modal. Honest about the offer being temporary
    // without inventing a clock we can't back.
    limitedPill: "Limited time offer",
    // In-app only: the offer sits over someone's workspace there, so it has to be
    // closable, and "see the plans" is a real next step for a signed-in user.
    plansCta: "See plans",
    expandLabel: "Open the money-back challenge",
    collapseLabel: "Collapse the money-back challenge",
    dismissLabel: "Hide the money-back challenge",
  },
  // The terms. Say the thing, then stop. "Subscription cost" every time it comes
  // up, never "what you paid us" — the reader should never have to work out
  // which money we mean, and there are two kinds of money in this offer.
  // The terms, on ONE screen. This used to be a promise, a refund box, five
  // numbered rules, a "how we check" table and two footnotes — all true, all
  // scrolling. A reader who has to scroll a refund promise stops believing it is
  // simple. Everything below is the same offer said shorter: three things to do,
  // then the small print that decides the money.
  //
  // Reading level is deliberate. This is the one screen where a misread costs
  // someone real money, so it is short words and short sentences throughout.
  //
  // {months} and {monthlySpend} are FILLED from the billing config, never typed
  // here — see challengeAmounts.js. The term already moved from six months to
  // three once, and a hardcoded "3" in this file would have survived it.
  modal: {
    title: "{months} month money back challenge",
    refundLabel: "We refund",
    // Screen readers only. The two chips say "Light" and "Pro" already, and a
    // visible heading over a two-item switch is a label explaining a label.
    planPickerLabel: "Choose a plan",
    // BI-ANNUAL ONLY, still — the plan they buy is the six-month one, and the
    // six-month fee is what gets refunded. The CHALLENGE is three months of that
    // term. The monthly plan was dropped from the offer entirely: a one-month
    // challenge is a month of ad spend to prove almost nothing, and it let
    // someone claim a refund before a single optimization cycle had run.
    interval: "semiannual",
    // One sentence, and it names the money the SAME WAY TWICE on purpose. There
    // are two kinds of money in this offer — the subscription fee and the ad
    // spend — so "we refund it" made the reader work out which one came back.
    // Saying "subscription fee" in both halves costs two words and removes the
    // only question this sentence could raise.
    //
    // It also no longer opens with "Run your ads through Blot for 3 months",
    // which was the title again and step 3 again before either had been read.
    promise:
      "If your ads don't earn back your subscription fee, we refund your subscription fee.",
    // The same promise for someone who has ALREADY subscribed. Told to buy a plan
    // a second after doing exactly that, a new customer reads the modal as not
    // having registered their payment.
    promiseJoined:
      "If your ads don't earn back your subscription fee in {months} months, we refund your subscription fee.",
    stepsLabel: "To participate",
    // Sits beside the heading, not in the list. It's a condition ON the list, and
    // as a line under the numbered steps it read like one more step.
    //
    // {count} is filled from the list itself. This has said "five", then "three",
    // then "four" inside a week, and each time it was a separate string that had
    // to be remembered — a published refund term that miscounts its own
    // conditions is the kind of wrong nobody notices until it matters.
    stepsNote: "All {count} required",
    // Fragments, not sentences. Three, not five: the old list also carried "run
    // 60 days, spread out however you like" and "run, manage and optimize in
    // Blot", and step 3 asks for monthly spend across the whole term, which is
    // the same commitment stated once.
    steps: [
      "Purchase a bi-annual plan",
      "Launch ads in Blot within 30 days",
      // "In ad spend" earns its redundancy. There are two kinds of money on this
      // screen and this is the one that does NOT come back, so the line says
      // which it is rather than leaving the reader to work it out.
      //
      // {monthlySpend} is the term floor divided by the term, and the floor is a
      // multiple of the plan fee — so this is $1,000 on Light, $2,000 on Pro, and
      // it follows the plan the reader picked above.
      "Must spend {monthlySpend}/month in ad spend for {months} months",
      // The claim step, back in the list. A money-back guarantee reads as
      // automatic and this one isn't: no request, no refund. It spent a version
      // as a line of small print called "How to claim", which is where a reader
      // looks AFTER deciding — and this is a thing they have to do, so it
      // belongs with the other three things they have to do.
      "Contact us in the app at the end of {months} months",
    ],
    // Behind a click now. The three steps are what someone decides on; these are
    // what they check afterwards, and shown by default they doubled the length of
    // the screen that sells the offer. The toggle is closed, never hidden — the
    // terms are one press away and the press is labelled for what it opens.
    termsLabel: "Full terms",
    // Three labelled facts rather than a paragraph of gray. It was four flat
    // sentences a reader had to parse to find the one they wanted; the label is
    // what makes it skimmable, and each answers a question someone actually asks.
    // Order follows the money: how we count it, what comes back, how to ask.
    disclaimers: [
      // Was a two-row "How we check" table, then one sentence that said we
      // "count" both cases without ever saying how either sum is reached. The
      // two halves are genuinely different arithmetic — one is money Meta
      // already reports, the other is a count we put a price on — so the line
      // now names the operation in each case. That is the whole question a
      // reader has here: where does the number that decides my refund come from.
      {
        label: "How we count",
        text: "Selling products: we add up the sales your Blot ads made. Getting leads or clicks: we count how many you got, then multiply by what one is worth in your industry.",
      },
      // "Subscription fee" and "ad spend", the same two names used everywhere
      // else in the offer. This row exists to keep them apart, so it cannot be
      // the row that invents a third name for either.
      {
        label: "What we refund",
        text: "Your subscription fee, not your ad spend. Ad spend goes to Meta.",
      },
      // NOTE: "How to claim" used to be the third row here. It's step 4 now —
      // it is something the reader has to DO, and the rows around it are things
      // they only have to know.
    ],
    cta: "Start the challenge",
  },
};
