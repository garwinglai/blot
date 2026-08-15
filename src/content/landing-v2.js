// Landing page v2 content (DTC ecom positioning, Meta-only v1)
// Strategist + operator framing. No creative claims (v2).

export const HERO_V2 = {
  // Eyebrow above the headline: "Your AI [Meta] Meta Ads Copilot"
  metaEyebrow: { pre: "Your AI", post: "Meta Ads Copilot" },
  // Split so "Meta ads" can carry the brand accent without markup in content.
  headline: {
    pre: "Make money and save time on your ",
    accent: "Meta Ads",
    post: "",
  },
  subhead:
    "The only AI that will run your entire Meta campaign from start to finish, with the goal to drive more customers.",
  // Signup CTA, used at the top of the page and again at the bottom.
  //
  // Names what the click produces. "Get Started" is true of every button ever
  // made, and it left the reader to guess what starts. "Campaign" is also the
  // honest word for what onboarding actually ends in — "Analyze my campaign"
  // would sell an audit this product doesn't hand back, and would assume the
  // reader already runs Meta ads, which most of the people this page is for
  // don't.
  //
  // ⚠️ "for free" is a claim the product has to honor. It holds because the
  // onboarding paywall is skippable and SIGNUP_GRANT covers about one campaign.
  // If either changes, this line is the first thing that becomes a lie.
  //
  // NOTE: this used to sit beside a `urlPlaceholder` field whose typed URL rode
  // a cookie into onboarding step 1. Both are gone — see StartCta.jsx.
  ctaPrimary: "Create a campaign for free",
  // Checks under the CTA. {signup} is filled in-component from SIGNUP_GRANT.
  //
  // ⚠️ LENGTH IS A LAYOUT CONSTRAINT. These sit two-up on mobile, so the two
  // longest strings share a row about 160px wide. "No credit card trial" and
  // "Made for business owners" were trimmed to fit — at their old lengths the
  // pair overflowed a 390px screen and each wrapped to a second line, which is
  // what made one-per-line the only option before. Keep new points this short.
  proofPoints: [
    "{signup} free credits",
    "No credit card",
    "Ad agency level AI",
    "For business owners",
  ],
  // The calls Blot makes, panning left to right under the ad strip. Every one
  // is signal then move: the number Blot saw, and what it decided to do about
  // it. That pairing is the product. A number on its own is a dashboard.
  // Kept short on purpose: a pill has to be readable in the time it crosses
  // the unfaded middle of the strip.
  moves: [
    { signal: "CPA $18 under break-even", move: "Scale budget 20%" },
    { signal: "Frequency hit 3.4", move: "Add 2 creatives" },
    { signal: "$500 spent, no sales", move: "Kill it" },
    { signal: "Still in learning", move: "Hold budget 3 days" },
    { signal: "Competitor ad live 14 months", move: "Rebuild it" },
    { signal: "Video at 2.8x ROAS", move: "Duplicate it" },
    { signal: "Page loads in 4.2s", move: "That's the leak" },
    { signal: "Meta changed attribution", move: "Numbers adjusted" },
    { signal: "Clicks cost 40% more", move: "Pause ad 3" },
    { signal: "Fatigue in 5 days", move: "Queue the refresh" },
  ],
  // The ads Blot generated, panning right to left above the chat demo. Ordered
  // so no two neighbours share a background tone as they slide past.
  marquee: [
    { src: "/landing/hero/ad-shoes.webp", alt: "Ad Blot generated for a running shoe" },
    { src: "/landing/hero/ad-soda.webp", alt: "Ad Blot generated for a prebiotic soda" },
    { src: "/landing/hero/ad-gym.webp", alt: "Ad Blot generated for a fitness program" },
    { src: "/landing/hero/ad-skincare.webp", alt: "Ad Blot generated for a face serum" },
    { src: "/landing/hero/ad-pet.webp", alt: "Ad Blot generated for a washable pet pad" },
    { src: "/landing/hero/ad-fashion.webp", alt: "Ad Blot generated for a linen blazer" },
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
export const HOW_IT_WORKS_V2 = [
  {
    id: "plan",
    eyebrow: "Step 1",
    title: "Strategize, plan, and launch with a single prompt",
    titleAccent: "single prompt",
    caption: "Blot creates, you approve. That's it.",
    prompt: "Create a campaign for my product with my $100/day budget",
  },
  {
    id: "brand",
    eyebrow: "Step 2",
    title: "Blot learns your business once, remembers forever",
    titleAccent: "remembers forever",
    caption:
      "No need to re-brief each time, and no AI slop. Blot learns your business and becomes your brand ambassador forever. Your business, your voice.",
    prompt: "Here's my store: nomohaus.com",
  },
  {
    id: "create",
    eyebrow: "Step 3",
    title: "Generate winning, on-brand ads in seconds",
    titleAccent: "in seconds",
    caption:
      "Share a product photo and/or competitor ad: Blot builds and/or replicates for you, instantly.",
    // No ad count in the ask. The carousel also carries ads for two other
    // businesses, so a number here would only ever contradict what's on screen.
    prompt: "Generate similar ads with my product, like this competitor's",
    promptImages: [
      { label: "Your product", src: "/products/couch/couch_test.webp" },
      { label: "Competitor ad", src: "/products/couch/Venicasa.jpg" },
    ],
    // Finished ads, not product renders: headline, benefit callouts, CTA. Two
    // sofa angles the ask above calls for, then two more businesses so the
    // section reads as "any product", not "furniture". Ordered so no two
    // neighbours share a palette as they slide past.
    generated: [
      { label: "Sofa ad Blot generated, real leather angle", src: "/landing/create/ad-sofa-1.webp" },
      { label: "Sofa ad Blot generated, durability angle", src: "/landing/create/ad-sofa-2.webp" },
      { label: "Ad Blot generated for a greens powder", src: "/landing/create/ad-greens.webp" },
      { label: "Ad Blot generated for a coffee subscription", src: "/landing/create/ad-coffee.webp" },
    ],
  },
  {
    id: "analyze",
    eyebrow: "Step 4",
    title: "Blot monitors your campaign, surfaces findings, and recommends action",
    titleAccent: "recommends action",
    caption:
      "Set Blot to monitor your campaigns daily or hourly, it's your choice. Or, turn off monitoring and ask Blot when you want.",
    prompt: "How are my ads doing?",
  },
];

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

// Real brand-kit data for the Step 1 showcase (NomoHaus, a live customer).
// Mirrors the app's three brand-kit tabs: Business, Brand, Creative Voice.
// Pulled from production business_profiles + branding.
export const NOMOHAUS_BRAND = {
  url: "nomohaus.com",
  href: "https://nomohaus.com",
  tabs: [
    {
      key: "business",
      label: "Business",
      name: "NomoHaus",
      industry: "Pets & Animals",
      description:
        "Stylish pet accessories — washable pee pads, elevated beds, and memory jars — that blend into modern homes.",
      audience:
        "Design-conscious pet parents who want premium, functional accessories that match their decor.",
    },
    {
      key: "brand",
      label: "Brand",
      tagline: "Playful pet goods for the design-obsessed",
      colors: [
        { hex: "#EFE3D6", label: "Sand" },
        { hex: "#BF605B", label: "Clay" },
      ],
      typography: ["Sans-serif", "Modern", "Minimal"],
    },
    {
      key: "creative",
      label: "Creative Voice",
      voice: ["Playful", "Conversational", "Approachable", "Refined"],
      valueProps: [
        "Ultra-absorbent core",
        "Machine washable & reusable",
        "Leak-proof protection",
        "Design-forward aesthetics",
      ],
      wordsToAvoid: ["cheap", "boring", "plastic", "clinical"],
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
    question: "Can I try Blot for free?",
    // {signup} is filled in-component from SIGNUP_GRANT; "N free credits" is highlighted.
    answer:
      "Yes. For a limited time, every account starts with {signup} free credits and no credit card required. Use them to research competitors, build a brand kit, generate ads, and plan a campaign.",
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
  eyebrow: "Pricing",
  heading: "Every plan does everything.",
  // {signup} is filled in-component from SIGNUP_GRANT.
  subhead: "Join for free and get {signup} credits to try.",
  // The models every plan can use. NOT "every model" — we route to three per
  // kind, and naming them right underneath makes that claim checkable and wrong.
  // What is true of every plan is that it gets ALL of these, and the heading
  // above the cards already carries that.
  models: {
    label: "Access to the following models",
    groups: [
      { kind: "Chat & strategy", names: ["Claude", "GPT-5.2", "Gemini"] },
      { kind: "Ad images", names: ["Nano Banana", "Flux", "Seedream"] },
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
  volume: [
    "About {n} campaigns a month",
    "About {n} performance analyses",
    "About {n} landing page reviews",
    "About {n} AI ad images",
  ],
  // planId maps to creditConfig PLANS[planId] for price + credits.
  plans: [
    {
      planId: "light",
      badge: "Best for new businesses",
      support: "Basic support",
    },
    {
      planId: "pro",
      badge: "Best for businesses already running ads",
      featured: true,
      support: "Priority support",
    },
  ],
  cta: "Try for FREE",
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
    body: "Run your ads through Blot. If they don't make back your subscription cost, we refund your subscription.",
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
  modal: {
    title: "Money-back challenge",
    refundLabel: "We refund",
    // Screen readers only. The two chips say "Light" and "Pro" already, and a
    // visible heading over a two-item switch is a label explaining a label.
    planPickerLabel: "Choose a plan",
    // BI-ANNUAL ONLY, still — the plan they buy is the six-month one, and the
    // six-month fee is what gets refunded. The CHALLENGE is three months of that
    // term. The monthly plan was dropped from the offer entirely: a one-month
    // challenge is a month of ad spend to prove almost nothing, and it let
    // someone claim a refund before a single optimization cycle had run. With
    // one plan there is nothing to switch between, so the tab control went too.
    interval: "semiannual",
    // Two short sentences: what to do, then what we owe you. The whole offer has
    // to survive one read at a glance, so this states the deal and nothing else
    // — no term mechanics, no scope limits. The rules below carry those.
    //
    // "Three months of running campaigns" is doing quiet work: it says the clock
    // measures time spent running ads, not calendar time since the card was
    // charged, without a clause explaining when the clock starts.
    promise:
      "Subscribe to one of our bi-annual plans. If you don't make back your subscription cost within three months of running campaigns through Blot, we'll refund it.",
    // The same promise for someone who has ALREADY subscribed. Told to "subscribe
    // to one of our bi-annual plans" a second after doing exactly that, a new
    // customer reads the modal as not having registered their payment.
    promiseJoined:
      "If you don't make back your subscription cost within three months of running campaigns through Blot, we'll refund it.",
    // NOTE: the refund used to be a `refund: "{price}"` / `refundNote: "Light or
    // Pro"` pair rendering "$299 or $599 (Light or Pro)". Both are gone: the
    // component now draws a column per plan straight from the plan table, so
    // there is no string here to fall out of step with what we charge. {spend}
    // in the rules below is still filled from creditConfig the same way.
    rules: [
      // AT LEAST ONE, not all of them. The refund claims Blot didn't earn its fee
      // back, which only holds if Blot built something — and this is the one rule
      // that's a database fact rather than a judgment call at verification time.
      // Scoped to one so an advertiser who arrives with live Meta campaigns keeps
      // optimizing what's already running instead of rebuilding it.
      //
      // The 30-day deadline is here rather than in a disclaimer because it's the
      // rule that starts the clock: without it a term could open in month five of
      // a prepaid six and close after the subscription had already lapsed.
      {
        name: "Launch in Blot",
        detail: "At least one campaign live from Blot within 30 days of subscribing.",
      },
      // 60 of ~91 days. NOT required to be consecutive: over three months a
      // stockout or a slow fortnight shouldn't void the whole thing, and total
      // days is the honest test of whether they ran ads through Blot.
      { name: "Run ads", detail: "60 days actually running, spread out however you like." },
      // Why a spend floor exists: without one, $1/day for the full window can
      // never clear the fee, so it would be an automatic refund. 3x means they
      // only need a 0.33 return to win, so it gates out nobody real. Rounded up
      // to a clean number, hence "about" — a refund term quoting $897 reads as
      // arithmetic the reader is expected to check.
      { name: "Ad spend", detail: "At least {spend}, about 3x your subscription cost." },
      {
        name: "Use Blot",
        detail:
          "Run, manage, and optimize your campaigns in Blot, with Meta connected the whole time.",
      },
      // The claim step, as step five rather than a section of its own. It IS a
      // condition — no request, no refund — and people assume a money-back
      // guarantee settles itself. Filed anywhere but the numbered list, it reads
      // as process the reader can skip.
      {
        name: "Reach out to us",
        detail:
          "After your three months, message us. We'll go through your account and confirm whether you qualified.",
      },
    ],
    // Named for what the reader wants, not for what the rows are. "Rules" made
    // this a section about our terms; the list is the same either way, and one
    // of these two titles answers the question they opened the modal with.
    rulesLabel: "How to get your refund",
    // Two things the numbered list doesn't say on its own: it's all of them, and
    // the whole challenge is scoped to what Blot ran. Campaigns already live on
    // Meta before Blot are outside it — for the run days, the spend floor, and
    // the payback math alike. The term length isn't repeated here: the promise
    // states it and step five says it again where it matters.
    rulesIntro: "All five required. Only campaigns built in Blot count.",
    judgeLabel: "How we check",
    // Sets up the split below rather than summarizing it. A line that restated
    // both rows would just be the section twice.
    judgeIntro: "Two ways, depending on what your ads are for.",
    // Same two-column shape as the rules. Not numbered: these are the two cases
    // a business falls into, not steps to work through.
    judge: [
      {
        name: "Selling products",
        detail: "We compare the sales your Blot campaigns made against your subscription cost.",
      },
      {
        name: "Leads or traffic",
        detail:
          "We value your Blot campaign conversions using your industry's benchmark, then compare that against your subscription cost.",
      },
    ],
    // Carries the whole asymmetry of the offer: the challenge is three months,
    // the refund is all six. A reader who works out that the challenge is
    // shorter than the plan will assume the refund is prorated unless we say
    // otherwise, and this sits directly under the number it qualifies.
    //
    // NOTE: this used to open with "Bi-annual plans only." Dropped — the promise
    // two lines above now says to subscribe to a bi-annual plan, and the same
    // fact twice on one screen reads as a caveat rather than an instruction.
    joinNote: "We refund all six months. Free credits don't count.",
    // NOTE: there used to be a third section, "How to get your refund", holding
    // three rows: ask us, if you stop, if you stay. Removed — the modal was too
    // long, its one condition became step five, and its other two rows are the
    // footnote below. "If you stay" was reassurance rather than a term, so it
    // went entirely.
    footnotes: [
      "We refund your subscription cost, not your ad spend. Ad spend goes to Meta.",
      "One refund, on your first six-month term. Cancel before it renews if you don't want a second.",
    ],
    cta: "Start the challenge",
  },
};
