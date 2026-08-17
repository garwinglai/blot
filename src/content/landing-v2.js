// Landing page v2 content (DTC ecom positioning, Meta-only v1)
// Strategist + operator framing. No creative claims (v2).

export const HERO_V2 = {
  // Eyebrow above the headline. Renders as "Your [Meta glyph] Meta Ads AI
  // Copilot", so the split is where the glyph goes, not where the meaning does.
  //
  // The platform now comes before the category: it read "Your AI [glyph] Meta
  // Ads Copilot", which front-loads the least specific word on the page. Every
  // product in this market is "your AI something". The fact that narrows it is
  // Meta, so Meta goes first and the glyph lands next to the word it belongs to.
  // Uppercased in the component, so the casing here is only for reading the
  // source.
  metaEyebrow: { pre: "Your", post: "Meta Ads AI Copilot" },
  // One string, no accent. Two short sentences, and the break between them is
  // where the line wraps on every phone, so the reader gets one claim per row
  // instead of a clause split across a turn.
  //
  // The two claims ARE the headline now. What Blot does is a mechanism, and a
  // mechanism is only interesting once someone wants the result, so the result
  // goes in the biggest type and the mechanism moves down to the subhead.
  //
  // ⚠️ Both claims are ones the product has to keep. "10+ hours a week" is
  // against running Meta ads by hand; "make money" is the money-back challenge's
  // whole premise. If that offer changes, this headline changes with it.
  //
  // ⚠️ Hero.jsx sizes this string with a coefficient measured against THIS text
  // (see the h1 there). Changing the words means re-running that sweep, or the
  // headline silently goes back to three rows on a phone.
  //
  // ⚠️ SEGMENTS, AND THE CONCATENATION MUST STAY EXACTLY THE OLD STRING:
  // "Save 10+ hours a week. Run ads that make money." The h1's clamp
  // coefficient is measured against those characters, so changing the words —
  // even a space between segments — puts the headline back to three rows on a
  // phone. Splitting it for colour is free; editing it is not.
  //
  // "Save" and "money" carry the accent because they are the two words that ARE
  // the offer: the time you get back and the reason to want it. Everything
  // between them is the detail that makes the two believable.
  //
  // NOTE: was a flat string, and before that "Make money and save time on your
  // Meta Ads" with the accent on "Meta Ads" in a {pre, accent, post} shape. Two
  // accents in different places is why this is a list rather than that shape.
  headline: [
    { text: "Save", accent: true },
    { text: " 10+ hours a week. Run ads that make " },
    { text: "money", accent: true },
    { text: "." },
  ],
  // The headline makes the promise; this makes it believable. Sentence one is
  // the mechanism (the three things Blot does, in the order it does them),
  // sentence two is the division of labour.
  //
  // Sentence two is a trade with a comma at the hinge: Blot takes the labour, the
  // reader keeps the authority. That second clause is the load-bearing half — every
  // reader who believes "AI runs your Meta ads" immediately thinks "not with my
  // money", and that doubt kills the scroll before any feature can answer it.
  //
  // ⚠️ This is the only place in the fold that says a human stays in charge, and
  // human-in-the-loop is a non-negotiable in CLAUDE.md. It survived the removal
  // of a whole "Nothing goes live until you say yes." row on exactly that basis.
  // Do not cut "you make the decisions" without putting the promise somewhere
  // else.
  //
  // ⚠️ Reading level is a measured target, not a vibe: the fold reads at
  // Flesch-Kincaid 1.0 against a 3rd-grade bar, in 26 words, down from grade 6.0
  // and 30 words. Re-score before adding anything here. The cuts worth keeping if this
  // grows back: no "performance" (abstract noun that only restated the ads), and
  // no "actually", because "run ads that ACTUALLY make money" quietly concedes
  // that ads usually don't.
  //
  // "your campaigns", not a pronoun. This used to end "monitors THEM daily",
  // where "them" reached back to the ads named in the sentence before it — but
  // that sentence is the headline now, and a pronoun reaching into a different
  // block of type points at nothing. Naming the object also puts the reader's
  // unit of work in the fold: a campaign is the thing they think they own.
  //
  // "monitors" is a deliberate keep. It is one of the two words in the fold over
  // two syllables and it costs about a grade level on its own ("watches" scores
  // a full point lower), but it is the word the product owner wants for what the
  // analyzer does.
  //
  // ⚠️ Every clause is checkable. Plans and builds: the strategist and creative
  // pipelines. Monitors: campaign_metrics_daily, which is a daily pull — so
  // dropping the word "daily" from the copy understates it rather than
  // overclaiming, which is the safe direction for a claim to be wrong in.
  // ONE paragraph, hard break between the entries. Not two <p>s: the second
  // sentence is the same thought as the first, so it wants a new row and NOT the
  // gap a paragraph would put above it. Hero.jsx joins these with a <br />.
  subhead: [
    "Blot plans, builds, and monitors your campaigns.",
    "Blot does the work, you make the decisions.",
  ],
  // NOTE: there was an `approval` line here, "Nothing goes live until you say
  // yes.", set on its own row in ink and medium. It is gone, and the promise it
  // carried is not: "you make the decisions" closes the subhead above. Two
  // sentences one line apart saying the reader stays in charge was the same
  // reassurance twice, and the second one was costing the fold a whole row.
  //
  // ⚠️ Human-in-the-loop is a non-negotiable in CLAUDE.md, so the fold has to
  // keep saying so somewhere. That job now sits entirely on the last clause of
  // `subhead` — do not drop it from there without putting it back somewhere else.
  //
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
  // longest strings share a cell about 160px wide. "No credit card trial" and
  // "Made for business owners" were trimmed to fit — at their old lengths BOTH
  // wrapped and the block turned to mush, which is what made one-per-line the
  // only option before.
  //
  // ONE of the four may exceed that, and it has to be the last one. "Best for
  // products & services" wraps to two lines in its cell, which is fine while it
  // is the only one doing it: the 2x2 block survives with a taller bottom row.
  // Two wrapping cells is the state that reads as broken.
  //
  // Spanning it across both columns instead was measured and rejected — it
  // leaves an empty cell beside point three and runs 12px taller than letting it
  // wrap. Keep the other three short.
  //
  // This one is a qualifier, not a perk, which is why it earns the exception:
  // the other three tell a reader what they get, and this tells them whether the
  // product is for them at all. That is worth a wrapped line.
  proofPoints: [
    "{signup} free credits",
    "No credit card",
    "Ad agency level AI",
    "Best for products & services",
  ],
  // The ads Blot generated, panning right to left above the chat demo. Ordered
  // so no two neighbours share a background tone as they slide past.
  // ⚠️ ORDER IS THE ARGUMENT. This runs ad, plan, ad, analysis, three times over.
  // Six ads in a row said Blot makes pictures, which is the smallest true thing
  // about it and the one claim every other AI ad tool also makes. Cutting a plan
  // and a read-out in between says it picks the campaign and then judges the
  // result — the work an agency actually bills for, and the bar CLAUDE.md sets.
  // A reader gets that from the SHAPE of the strip before reading a word, so
  // keep the alternation if the cards ever change.
  //
  // ⚠️ Plain words, on purpose, and they are not the words the codebase uses.
  // Goal is objective, Who is audience, Views are impressions, Clicks are CTR.
  // Every one of those is the same fact at a third the reading age, and a reader
  // who knows the technical term still reads the plain one correctly — which is
  // the test. The whole strip scores below 3rd grade; re-check before editing.
  //
  // ⚠️ Illustrative, not live. These numbers are not read from any campaign, so
  // they must stay plausible rather than impressive: bars that all sit near 100%
  // would be a performance claim nothing backs.
  marquee: [
    { kind: "ad", src: "/landing/hero/ad-shoes.webp", alt: "Ad Blot generated for a running shoe" },
    {
      kind: "plan",
      id: "plan-shoes",
      title: "Campaign plan",
      rows: [
        { label: "Goal", value: "Sales" },
        { label: "Budget", value: "$50 a day" },
        { label: "Who", value: "Runners, 25 to 40" },
      ],
    },
    { kind: "ad", src: "/landing/hero/ad-soda.webp", alt: "Ad Blot generated for a prebiotic soda" },
    {
      kind: "analysis",
      id: "analysis-soda",
      title: "How it is doing",
      bars: [
        { label: "Views", pct: 82 },
        { label: "Clicks", pct: 46 },
        { label: "Leads", pct: 28 },
      ],
      note: "Add new ads. These ones are worn out.",
    },
    { kind: "ad", src: "/landing/hero/ad-gym.webp", alt: "Ad Blot generated for a fitness program" },
    {
      kind: "plan",
      id: "plan-gym",
      title: "Campaign plan",
      rows: [
        { label: "Goal", value: "Leads" },
        { label: "Budget", value: "$40 a day" },
        { label: "Who", value: "Gym goers near you" },
      ],
    },
    { kind: "ad", src: "/landing/hero/ad-skincare.webp", alt: "Ad Blot generated for a face serum" },
    {
      kind: "analysis",
      id: "analysis-skincare",
      title: "How it is doing",
      bars: [
        { label: "Views", pct: 71 },
        { label: "Clicks", pct: 58 },
        { label: "Sales", pct: 39 },
      ],
      note: "Put more money here. This ad wins.",
    },
    { kind: "ad", src: "/landing/hero/ad-pet.webp", alt: "Ad Blot generated for a washable pet pad" },
    {
      kind: "plan",
      id: "plan-pet",
      title: "Campaign plan",
      rows: [
        { label: "Goal", value: "Sales" },
        { label: "Budget", value: "$80 a day" },
        { label: "Who", value: "Past buyers" },
      ],
    },
    { kind: "ad", src: "/landing/hero/ad-fashion.webp", alt: "Ad Blot generated for a linen blazer" },
    {
      kind: "analysis",
      id: "analysis-fashion",
      title: "How it is doing",
      bars: [
        { label: "Views", pct: 64 },
        { label: "Clicks", pct: 19 },
        { label: "Sales", pct: 11 },
      ],
      note: "Turn this ad off. It costs too much.",
    },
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

export const HOW_IT_WORKS_V2 = [
  {
    id: "plan",
    eyebrow: "Step 1",
    title: "Plan and launch campaigns with a single prompt",
    titleAccent: "single prompt",
    caption: "Blot creates, you approve. That's it.",
    prompt: "Create a campaign for me, $100/day budget",
  },
  {
    id: "brand",
    eyebrow: "Step 2",
    title: "Learns your business once, remembers forever",
    titleAccent: "remembers forever",
    caption:
      "Share your website once, Blot remembers your business and voice forever.",
    prompt: "Here's my store: website.com",
  },
  {
    id: "create",
    eyebrow: "Step 3",
    title: "Research and generate on-brand ads, in seconds",
    titleAccent: "in seconds",
    caption:
      "Generate ads from scratch or have Blot research and copy winning ads.",
    // TWO asks, because this step does two jobs and one sentence kept having to
    // say "and/or" to cover both. Research first, then generate from what it
    // found — which is also the order a person actually does it in.
    //
    // No ad count in either ask. The carousel also carries ads for two other
    // businesses, so a number here would only ever contradict what's on screen.
    prompt: [
      "Research winning ads for my product.",
      "Generate ads for my product, copy winning ads.",
    ],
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
    // ⚠️ titleAccent must stay an exact substring of title — StepTitle splits on
    // it — so the two move together or the accent silently stops rendering.
    title: "Monitors your campaigns, recommends next steps",
    titleAccent: "recommends next steps",
    caption:
      "Blot watches and analyzes your campaign performance, then recommends next steps. Your call to approve or deny.",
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
  // ⚠️ {signup} IS A TOKEN, NOT A NUMBER. It is filled in-component from
  // SIGNUP_GRANT so the grant can never drift from billing config. Typing "3,000"
  // here would create a second source of truth for a number the product has to
  // honour, which is exactly the bug the CTA block already carries a warning
  // about.
  //
  // ⚠️ It must also still read "{signup} credits" as a phrase: the component
  // passes `${fmt(SIGNUP_GRANT)} credits` to HighlightText as the accent, and
  // HighlightText falls back to PLAIN TEXT when the accent is not a substring.
  // Drop the word "credits" and the plum highlight silently disappears.
  //
  // One line, not two. This used to be "Every plan does everything." over "Join
  // for free and get {signup} credits to try." — the heading was answering a
  // question nobody asked at the top of a pricing section.
  // Two parts so the phone break lands in ONE place. Left to wrap on its own the
  // line broke wherever the width ran out, which on a narrow phone split "3,000"
  // from "credits" and left a number stranded at the end of a row.
  headingLead: "Join and get",
  heading: "{signup} credits to try",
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
  // One label for BOTH plan cards. Matches the FAQ block's button word for word,
  // so every "start using Blot" control on the page reads the same. The hero and
  // nav deliberately differ ("Create a campaign - it's free") because they are
  // selling the action to someone who has read nothing yet.
  //
  // Hyphen, not an em dash, and sentence case rather than shouted FREE, per the
  // UI copy rules.
  cta: "Try it - it's free",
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
