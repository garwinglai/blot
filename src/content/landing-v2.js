// Landing page v2 content (DTC ecom positioning, Meta-only v1)
// Strategist + operator framing. No creative claims (v2).

export const HERO_V2 = {
  eyebrow: "Early Access",
  eyebrowDetail: "Joining 150+ DTC founders",
  headline: "Make more money from your ads.",
  headlineFoil: "Without becoming an expert.",
  subhead: "Blot is the AI strategist and operator for your Meta ads.",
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

export const CAPABILITIES_V2 = [
  {
    id: "strategy",
    headline: "Knows your brand.",
    subline: "Drop your URL. Blot builds your strategy.",
    description:
      "Blot studies your store, your products, and your customers. Audiences, budget, target CPA, all picked for your brand.",
  },
  {
    id: "monitoring",
    headline: "Earn more.",
    subline: "Blot watches your campaigns. Surfaces the next move.",
    description:
      "Daily monitoring. Catches winners early so you scale. Spots losers fast so you waste less.",
  },
  {
    id: "operations",
    headline: "Work less.",
    subline: "Blot recommends. You approve. Done.",
    description:
      "Five minutes in chat instead of an hour in Ads Manager. Scale, kill, duplicate, test new audiences. Say what you want, Blot does it.",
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
    image: "/blottie/coffee.png",
    alt: "Blottie reading your brand",
    title: "I set up your strategy.",
    bullets: [
      "Audience, budget, target CPA, structure",
      "Backed by industry benchmarks and your own data",
    ],
  },
  {
    image: "/blottie/chart.png",
    alt: "Blottie watching campaigns",
    title: "I watch your campaigns daily.",
    bullets: [
      "Phase detection, learning gates, sample-size checks",
      "Surfaces what's working before you'd notice",
    ],
  },
  {
    image: "/blottie/construction.png",
    alt: "Blottie acting on campaigns",
    title: "I tell you the next move and do it.",
    bullets: [
      "Scale, kill, duplicate, with the reasoning attached",
      "You approve every move",
    ],
  },
];

export const FAQS_V2 = [
  {
    question: "When does Blot launch?",
    answer: "Early Access is rolling out now. Join the waitlist and we'll send you a private invite when your spot opens.",
    shimmer: { delay: 0, duration: 8 },
  },
  {
    question: "Does Blot make the creative?",
    answer:
      "Not yet. Right now Blot is your strategist and operator. It handles setup, monitoring, and scale or kill decisions on your existing creative. Creative generation is on the roadmap for v2.",
    shimmer: { delay: 5.2, duration: 9 },
  },
  {
    question: "What platforms does Blot work with?",
    answer:
      "Meta ads at launch (Facebook and Instagram). We integrate with Shopify for product and order data, and Canva for asset import. More platforms coming after v1.",
    shimmer: { delay: 2.5, duration: 6 },
  },
  {
    question: "Who is Blot for?",
    answer:
      "DTC and Shopify brands running their own Meta ads. Whether you're a founder doing it solo, a small team without a media buyer, or a brand frustrated with your agency, Blot adapts to you.",
    shimmer: { delay: 1.8, duration: 7 },
  },
  {
    question: "Does Blot run ads without my approval?",
    answer:
      "No. Blot recommends, you approve. Every change comes with the reasoning. Full audit log of every action.",
    shimmer: { delay: 3.4, duration: 7 },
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
