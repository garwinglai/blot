// Landing page v2 content (DTC ecom positioning, Meta-only v1)
// Strategist + operator framing. No creative claims (v2).

export const HERO_V2 = {
  banner: {
    badge: "FREE",
    label: "early access · join before",
    deadline: "2026-06-05T23:59:59",
    socialProof: "200+ businesses joined",
  },
  scopeLine: "Research, creatives, advertising. All in one chat.",
  headline: "Making Advertising Easy",
  headlineFoil: "Your AI Copilot for Meta Ads",
  subhead: "Setup, optimization, and reporting. All in one chat.",
  emailPlaceholder: "your@email.com",
  ctaLabel: "Get early access",
  successMessage: "You're in. Check your email for the next steps.",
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

export const TESTIMONIALS = [
  {
    quote: "I was the guy pasting screenshots into ChatGPT. Blot just does it for me now.",
    name: "Sarah K.",
    brand: "Sage & Stone",
  },
  {
    quote: "Spent 4 hours a week on Meta. Now it's 15 minutes and my ROAS is up.",
    name: "Mike R.",
    brand: "Northwoods Goods",
  },
  {
    quote: "Cancelled my agency the week I joined. Wish I'd done it sooner.",
    name: "Alex P.",
    brand: "Linen & Loom",
  },
  {
    quote: "Finally know what to do when a campaign tanks. Blot just tells me.",
    name: "Priya S.",
    brand: "Sun Salt Co.",
  },
  {
    quote: "Setup took 10 minutes. First campaign launched the same afternoon.",
    name: "Jordan T.",
    brand: "Field Day",
  },
  {
    quote: "I stopped second-guessing every budget change. Blot has the math.",
    name: "Marcus L.",
    brand: "Drift Supply",
  },
  {
    quote: "It's like having a media buyer on Slack. Without the retainer.",
    name: "Lena W.",
    brand: "Ember Goods",
  },
];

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

// Per-logo size override: Shopify PNG has extra top whitespace,
// so we render it slightly larger to match the others' visual weight.
export const INTEGRATIONS_V2 = [
  { name: "Meta", icon: "/integrations/greyscale/meta_greyscale.png" },
  { name: "Shopify", icon: "/integrations/greyscale/shopify_greyscale.png", size: 24 },
  { name: "Canva", icon: "/integrations/greyscale/canva_greyscale.png" },
  { name: "Figma", icon: "/integrations/greyscale/figma_greyscale.png" },
  { name: "Google", icon: "/integrations/greyscale/google_greyscale.png" },
];

export const HOW_IT_WORKS = [
  {
    id: "brand",
    image: "/blottie/coffee.png",
    alt: "Blottie learning your brand",
    title: "Learn your brand",
    caption: "Drop your URL. I pull your colors, logo, and voice into a brand kit.",
  },
  {
    id: "plan",
    image: "/blottie/tilting.png",
    // tilting.png is square (454×452) vs the others' 650×510 with whitespace,
    // so render it smaller to match their visual weight.
    imgClassName: "w-[60px] h-[60px] object-contain mb-[12px]",
    alt: "Blottie planning with you",
    title: "Plan your campaigns",
    caption: "Audience, budget, and targets. You sign off before anything runs.",
  },
  {
    id: "execute",
    image: "/blottie/construction.png",
    alt: "Blottie launching campaigns",
    title: "Execute on approval",
    caption: "I push them straight to Meta. Live in one click, once you approve.",
  },
  {
    id: "monitor",
    image: "/blottie/chart.png",
    alt: "Blottie monitoring performance",
    title: "Monitor, scale, recommend",
    caption: "Daily checks. I bring you the next move with the reasoning attached.",
  },
];

export const FAQS_V2 = [
  {
    question: "Why not just use Claude and Meta MCP?",
    answer:
      "Claude with Meta MCP can take actions, but it starts fresh every time. Blot is built around your account:",
    bullets: [
      {
        lead: "It learns over time.",
        text: "Blot calibrates to your account and gets sharper with every campaign.",
      },
      {
        lead: "It stays focused on ads.",
        text: "It holds your business context and campaign history, so it never drifts off task.",
      },
      {
        lead: "One workspace.",
        text: "Your Meta, Shopify, and Canva connected in a single place.",
      },
      {
        lead: "It monitors for you.",
        text: "Blot watches performance over time and surfaces problems and next moves before you would catch them.",
      },
    ],
    shimmer: { delay: 0, duration: 8 },
  },
  {
    question: "Who is Blot for?",
    answer:
      "Right now Blot serves DTC brands running their own Meta ads. We're expanding soon, and service businesses are next. Anyone can join the waitlist today, and we'll reach out as we open up to your space.",
    shimmer: { delay: 0, duration: 8 },
  },
  {
    question: "Is Blot on autopilot?",
    answer:
      "Blot only does what you want. It surfaces recommendations, but never launches, changes, or kills anything without your approval. And it won't run 24/7 on its own.",
    shimmer: { delay: 3.4, duration: 7 },
  },
  {
    question: "Does Blot have control of my budget?",
    answer:
      "No. Blot recommends budget moves grounded in your business, your product margins, your market research, and how your campaigns are performing, never generic rules. You approve every one. When to scale a winner or cut a loser is always your call, and your spend never changes without your sign-off.",
    shimmer: { delay: 5.2, duration: 9 },
  },
  {
    question: "Does Blot generate creatives?",
    answer:
      "Yes, but not from a blank prompt. Blot is strong at working from what you have. Remove or swap backgrounds, turn a product photo into ad variations, and polish existing assets. You can also upload your own images or import them from Canva.",
    shimmer: { delay: 2.5, duration: 6 },
  },
  {
    question: "Does Blot only work for Meta?",
    answer:
      "For now, yes. Blot runs Meta ads (Facebook and Instagram) at launch. It connects to Shopify for product and order data, and Canva for assets. More ad platforms are coming after launch.",
    shimmer: { delay: 1.8, duration: 7 },
  },
  {
    question: "Will Blot rack up costs running nonstop?",
    answer:
      "No. Blot isn't an always-on agent that sits in the background and burns through usage. It only works when there's a reason to. Run it on demand, or set a schedule like twice a day, and Blot checks in then and nothing more. No idle compute, no runaway bills.",
    shimmer: { delay: 4.1, duration: 8 },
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
