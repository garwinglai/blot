// Landing page v2 content (DTC ecom positioning, Meta-only v1)
// Strategist + operator framing. No creative claims (v2).

export const HERO_V2 = {
  // Eyebrow above the headline: "Your AI [Meta] Meta Ads Copilot"
  metaEyebrow: { pre: "Your AI", post: "Meta Ads Copilot" },
  headline: "Make more money running Meta ads, spend less time doing it.",
  subhead:
    "Improve your ROAS while spending a fraction of your time running ads. Blot is trained on marketing best practices, and keeps up to date with changes on Meta to help you run ads that drive more customers.",
  // Signup CTA (direct signup, free credits from SIGNUP_GRANT)
  ctaPrimary: "Analyze my campaign for FREE",
  // Checks under the CTA. {signup} is filled in-component from SIGNUP_GRANT.
  proofPoints: ["{signup} free credits", "No credit card trial", "Ad agency level AI"],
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

// How it works = the proof walkthrough. Five steps, each shown with a real
// product screenshot/asset (the `asset` path). `prompt` is the chat line that
// triggers the step; `badge` flags not-yet-live capability (IG analysis).
// Asset slots render labeled placeholders until the real export is dropped in.
export const HOW_IT_WORKS_V2 = [
  {
    id: "plan",
    eyebrow: "Step 1",
    title: "Strategize, plan, create campaign with a single prompt.",
    titleAccent: "single prompt",
    caption: "Blot creates, you approve. That's it.",
    prompt: "Create a campaign for my product with my $100/day budget.",
    asset: null,
    assetLabel: "Campaign plan brief + ad setup summary",
  },
  {
    id: "brand",
    eyebrow: "Step 2",
    title: "Blot learns about your business once, remembers forever.",
    titleAccent: ["learns", "forever"],
    caption:
      "No need to re-brief each time, and no AI slop. Blot learns your business and becomes your brand ambassador forever. Your business, your voice.",
    prompt: "here's my store: nomohaus.com",
  },
  {
    id: "create",
    eyebrow: "Step 3",
    title: "Generate winning, on-brand ads in seconds.",
    titleAccent: ["Generate", "in seconds"],
    caption:
      "Share a product photo and/or competitor ad: Blot builds and/or replicates for you, instantly.",
    prompt: "generate a similar ad for me with my product",
    asset: null,
    assetLabel: "Image-gen grid (see CreativeShowcase)",
    // No ad count in the ask. The carousel below also carries ads for two other
    // businesses, so a number here would only ever contradict what's on screen.
    exchange: {
      user: "Generate similar ads with my product, like this competitor's",
      userImages: [
        { label: "Your product", src: "/products/couch/couch_test.webp" },
        { label: "Competitor ad", src: "/products/couch/Venicasa.jpg" },
      ],
      reply: "On it. Building on-brand variations from your product and that reference.",
      action: "Ads ready",
      cta: "Review",
    },
    // Finished ads, not product renders: headline, benefit callouts, CTA. Two
    // sofa angles the exchange above asks for, then two more businesses so the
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
    title: "Blot monitors your campaign, surface findings, and recommends action.",
    titleAccent: ["monitors", "findings", "action"],
    caption:
      "Set Blot to monitor your campaigns daily or hourly, it's your choice. Or, turn off monitoring and ask Blot when you want.",
    prompt: "how are my ads doing?",
    asset: null,
    assetLabel: "Daily report + growth recommendation approval card",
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
// component reads them from creditConfig (PLANS.light, PLANS.pro, PRO_SIGNUP_BONUS)
// so the page can never drift from billing. This holds the copy + per-plan use
// cases only. Both plans get the full team and every model — the only difference
// is monthly credit volume, so the use-case counts scale ~3x from Light to Pro.
export const PRICING_V2 = {
  eyebrow: "Pricing",
  heading: "Every plan does everything.",
  // {signup} is filled in-component from SIGNUP_GRANT.
  subhead: "Join for free and get {signup} credits to try.",
  // "Access to every model" showcase — every plan uses all of these.
  models: {
    label: "Access to every model",
    groups: [
      { kind: "Chat & strategy", names: ["Claude", "GPT-5.2", "Gemini"] },
      { kind: "Ad images", names: ["Nano Banana", "Flux", "Seedream"] },
    ],
  },
  // planId maps to creditConfig PLANS[planId] for price + credits.
  plans: [
    {
      planId: "light",
      badge: "Best for new businesses",
      useCases: [
        "Launch 2 to 3 campaigns a month",
        "About 60 AI ad images from your product photos",
        "Run a performance analysis whenever you want",
      ],
    },
    {
      planId: "pro",
      badge: "Best for businesses already running ads",
      featured: true,
      useCases: [
        "Everything in Light, 3x the volume",
        "Run 8 to 10 campaigns a month",
        "About 200 AI ad images",
        "Analyze every campaign, as often as you want",
      ],
    },
  ],
  // Shared across both plans — the parts that never change by tier.
  sharedFeatures: [
    "Connect Meta, Shopify, Canva",
    "Your approval before anything goes live",
    "Buy more credits anytime, they never expire",
  ],
  cta: "Try for FREE",
  // Honest, usage-based billing: credits are spent at the real cost of the work.
  // Cheaper models and quick answers cost less; the flagship model and image
  // generation cost more. No fixed per-message fee, no markup games.
  usageNote:
    "You only spend credits for what the AI actually uses. A quick answer costs a few. Building a full campaign with images costs more. Cheaper models cost fewer credits, so you never overpay for work that did not need them.",
};
