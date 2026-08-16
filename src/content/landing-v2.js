// Landing page v2 content (DTC ecom positioning, Meta-only v1)
// Strategist + operator framing. No creative claims (v2).

export const HERO_V2 = {
  // Eyebrow above the headline: "Your AI [Meta] Meta Ads Copilot"
  metaEyebrow: { pre: "Your AI", post: "Meta Ads Copilot" },
  // One string, no accent. The sentence is a trade with a comma at the hinge —
  // Blot takes the labour, the reader keeps the authority — and it is already
  // built out of that contrast, so colouring half of it just says the same thing
  // twice in a second medium. The line reads as one thought at full strength.
  //
  // ⚠️ The second clause is the human-in-the-loop promise CLAUDE.md makes
  // non-negotiable. It stops being true the moment anything executes without
  // approval.
  //
  // NOTE: was "Make money and save time on your Meta Ads" with a plum accent on
  // "Meta Ads" — which sold the outcome, left the mechanism to the subhead, and
  // spent the page's one highlight on a platform name the eyebrow already says
  // one line above. The `{pre, accent, post}` shape went with it; there is no
  // accent left to position, and Hero.jsx no longer renders an empty span.
  headline: "Blot does the work, you make the decisions.",
  // The headline makes the promise; these two lines make it believable. They
  // split by what they answer, which is why they are two paragraphs and not one.
  //
  // This one is "what happens and what do I get": sentence one is the mechanism
  // (the three things Blot does, in the order it does them), sentence two is the
  // payoff. Mechanism first, because a payoff nobody can picture the shape of is
  // just a boast.
  //
  // ⚠️ Every clause is checkable, on purpose. Plans and drafts: the strategist
  // and creative pipelines. Monitors daily: campaign_metrics_daily. And the two
  // claims at the end are ones the product has to keep — ">10 hours a week" is
  // against doing this by hand, and "actually make money" is the money-back
  // challenge's whole premise. If that offer changes, this line changes with it.
  //
  // NOTE: this used to end on "ad agency quality at 1/50th of the cost." Two
  // problems. "Quality" is Blot grading its own homework, which is the weakest
  // kind of claim, and the price contrast is already MARKETING_TEAM's whole job
  // three sections down, where it lands harder with a real $3,000 on it. It
  // also framed Blot as the cheap agency when the product bar is the better
  // one. Price belongs in the section built for it, not in the 21 words that
  // decide whether anyone scrolls.
  subhead:
    "Blot plans the campaign, makes the ads, and monitors performance every day. Save >10 hours a week. Run ads that actually make money.",
  // Its own row, and the load-bearing one. Every reader who believes "AI runs
  // your Meta ads" immediately thinks "not with my money," and that doubt kills
  // the scroll before any feature can answer it. Buried as the last sentence of
  // the paragraph above it was read at the speed of the paragraph; on its own
  // line, in ink and medium where the subhead is slate, it is the last thing the
  // eye lands on before the button.
  //
  // ⚠️ Human-in-the-loop is a non-negotiable in CLAUDE.md. This sentence stops
  // being true the moment anything executes without approval.
  approval: "You approve every move before it goes live.",
  // Signup CTA, used at the top of the page and again at the bottom.
  //
  // Names what the click produces. "Get Started" is true of every button ever
  // made, and it left the reader to guess what starts. "Campaign" is also the
  // honest word for what onboarding actually ends in — "Analyze my campaign"
  // would sell an audit this product doesn't hand back, and would assume the
  // reader already runs Meta ads, which most of the people this page is for
  // don't.
  //
  // ⚠️ "it's free" is a claim the product has to honor. It holds because the
  // onboarding paywall is skippable and SIGNUP_GRANT covers about one campaign.
  // If either changes, this line is the first thing that becomes a lie.
  //
  // Three surfaces render this one string: the hero, the closing CTA, and the
  // nav button. The nav used to say "Try for FREE" on its own, which asked for
  // something different from what the page's own button asked for, one screen
  // apart. Keep them on the same constant.
  //
  // NOTE: this used to sit beside a `urlPlaceholder` field whose typed URL rode
  // a cookie into onboarding step 1. Both are gone — see StartCta.jsx.
  ctaPrimary: "Create a campaign - it's free",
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
