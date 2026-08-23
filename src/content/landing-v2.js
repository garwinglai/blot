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
  // ⚠️ NEITHER "META" NOR "AI" APPEARS HERE ANY MORE, and the glyph is now the
  // only thing naming the platform. It read "Your [glyph] Meta Ads AI Copilot",
  // which said Meta twice — once as a word and once as the mark right beside it
  // — and spent its other word on "AI", which is true of every product in this
  // market and therefore narrows nothing.
  //
  // The mark stays because it is not a word: it puts the platform in the fold at
  // a glance, in the one spot of brand blue on the page, without the eyebrow
  // having to spend type on it.
  metaEyebrow: { pre: "Your", post: "Ads Copilot" },
  // One sentence, and a long one: 71 characters against the 39 of the headline
  // before it. It is three rows of type on every phone, where the last two
  // headlines were two, and that is the single biggest fact about this fold.
  //
  // The subject changed with it. Every earlier headline here was about the ads
  // or the reader ("Meta ads that…", "Save 10+ hours…"); this one is about US,
  // in the first person, and the reader arrives second. That is a real trade —
  // it buys a claim no product sentence can make, which is that somebody built
  // this on purpose and will stand behind it — and the subhead answers it by
  // handing the page straight back ("Don't believe us, try it yourself.").
  //
  // "smart enough" carries the accent, alone. The sentence's whole argument is
  // that other tools are not, so that is where the eye should land; "entire" is
  // the runner-up and was left plain because two accents in a three-row headline
  // make the reader pick between them.
  //
  // ⚠️ "run your entire Meta campaign" is the strongest autonomy claim this page
  // has ever made, and NOTHING in the fold now says a person approves anything —
  // not the headline, not the subhead, not the four checks. The product still
  // gates every launch. CLAUDE.md calls human-in-the-loop non-negotiable, so
  // this is the gap to close first if the fold is revisited.
  //
  // ⚠️ Hero.jsx sizes this string with a coefficient measured against THIS text
  // (see the h1 there). Changing the words means re-running that sweep, or the
  // headline silently takes a fourth row and pushes the ad strip off the fold.
  //
  // ⚠️ SEGMENTS, AND THE CONCATENATION MUST STAY EXACTLY:
  // "We built an agent that's smart enough to run your entire Meta campaign."
  // Splitting it for colour is free; editing it is not.
  //
  // NOTE: was "Meta ads that build and run themselves." (39 chars, two rows),
  // and before that "Save 10+ hours a week. Run ads that make money.", and
  // before that "Make money and save time on your Meta Ads".
  headline: [
    { text: "We built an agent that's " },
    { text: "smart enough", accent: true },
    { text: " to run your entire Meta campaign." },
  ],
  // Four words and a dare. The subhead was two full sentences of mechanism
  // ("Ask Blot to build, manage, and optimize your Meta campaigns. Trained on ad
  // agency level intelligence.") and it is now the shortest line in the fold.
  //
  // It has to be. The headline grew to 71 characters and three rows, and at the
  // old subhead length the left column overflowed its anchor by 28px on a 390px
  // iPhone — the ad strip slipped from breaking the fold at 75% to 78%. Cutting
  // the subhead to one row bought 55px back and put the strip at 75% on every
  // phone again. These two fields share one height budget; that is not a
  // coincidence of this edit, it is how this fold works.
  //
  // It also does the only job left. The headline is a claim about us, made in
  // the first person, and the natural reader response to a stranger claiming
  // their thing is smart is "sure it is". Answering that directly, and pointing
  // at the button underneath, is worth more than a third sentence of mechanism
  // that the same reader has no reason yet to believe.
  //
  // ⚠️ WHAT LEFT WITH IT. The fold no longer says what Blot does in concrete
  // terms — no "build", no "manage", no "optimize", no campaigns, no agency
  // claim. Everything above the button is now one assertion and one dare. That
  // is a deliberate bet on the CTA doing the persuading; it is also the reason
  // the four checks below are the only specifics left in the fold.
  //
  // ⚠️ And human-in-the-loop left here first. This used to end "Blot does the
  // work, you make the decisions" — see the ⚠️ on `headline` above.
  //
  // Still an ARRAY even at one entry. Hero.jsx joins entries with <br />, so a
  // second line can come back without touching the component.
  subhead: ["Don't believe us, try it yourself."],
  // NOTE: there was an `approval` line here, "Nothing goes live until you say
  // yes.", set on its own row in ink and medium. It is gone, and so is the
  // subhead clause that replaced it. The promise now lives in `proofPoints` as
  // "You approve it all" — see the ⚠️ on `subhead` above.
  //
  // Signup CTA. Rendered by the hero and by the nav button.
  //
  // ⚠️ EVERY SIGNUP BUTTON ON THE PAGE NOW READS THE SAME. This string,
  // `PRICING_V2.cta` and the literal in CTA.jsx are three copies of one label by
  // intent, not by accident — change one and change all three, or the page goes
  // back to asking for the same thing in three different voices. The only
  // signup control deliberately left alone is the money-back challenge modal's
  // "Start the challenge", which is the last step of a specific offer.
  //
  // It is the READER'S line, not ours, and that is the whole point of it. The
  // headline is us making a claim in the first person ("We built an agent…") and
  // the subhead hands the page straight back ("Don't believe us, try it
  // yourself"). This is the reader answering. Three blocks, one conversation,
  // and the button is the reader's half of it — which is also why it is the one
  // string on the page that reads as speech rather than as a label.
  //
  // ⚠️ ONE CLAIM THE PRODUCT HAS TO HONOR, down from three. "Free" holds the way
  // it always did: the onboarding paywall is skippable and SIGNUP_GRANT covers
  // about one campaign. The previous label also promised a "trial" (which was
  // really a usage cap, not a clock) and "early access" (a gate that does not
  // exist — this button opens signup immediately, there is no waitlist). Both
  // are gone from the page entirely; the four checks that repeated them were
  // replaced in the same pass.
  //
  // "test", not "try". A test is something the reader runs on US, which is the
  // posture the subhead just invited. "Try" is what every free-tier button on
  // the internet says.
  //
  // NOTE: was "Get Free Trial - Early Access", and before that "Create a
  // campaign - it's free". Sentence case again, in line with the UI copy rules
  // the title-cased version was a deliberate exception to.
  //
  // NOTE: this used to sit beside a `urlPlaceholder` field whose typed URL rode
  // a cookie into onboarding step 1. Both are gone — see StartCta.jsx.
  ctaPrimary: "Let me test it for free",
  // A heading and three qualifiers, not four unlabelled perks.
  //
  // The heading is what changed the block's job. The four checks used to be
  // things the reader GETS (free trial, no card, early access) with one
  // qualifier hiding at the end; these are three things the reader IS, and the
  // heading is what makes that legible in a glance instead of reading as a
  // feature list that lost its verbs.
  //
  // "Only" is doing the work. A page that tells a visitor it might not be for
  // them is making a claim about its own standards, and it is the one move in
  // this fold that costs the reader nothing to believe — every other line above
  // it is us asserting something about us.
  //
  // ⚠️ THREE ITEMS, NOT FOUR, AND THE COUNT IS LOAD-BEARING. The block was a 2x2
  // grid; three entries in two columns is a 2+1 with a hole in the corner, which
  // is the ragged edge this file has twice been rewritten to avoid. Three
  // entries stack in ONE column instead — see Hero.jsx, where the grid
  // collapses to a single column and the heading sits above it.
  //
  // ⚠️ LENGTH IS STILL A LAYOUT CONSTRAINT, but a looser one now. One column
  // means each line has the full text width (~342px at 390) rather than half of
  // it, so all three fit on one row each with room over. The budget is the
  // stacked HEIGHT: four rows of type where there used to be two, which is 32px
  // of the fold and is why the gap above this block tightened to pay for it.
  //
  // NOTE: was "{signup} free credits" / "No credit card" / "Early access perks"
  // / "Best for products & service biz". `{signup}` interpolation is gone with
  // them — SIGNUP_GRANT is now named only in the closing CTA. The placeholder
  // still works in Hero.jsx if a credits line ever comes back.
  proofTitle: "Only for people who:",
  proofPoints: [
    "want to save time",
    "want to run successful ads",
    "want to be ahead of the curve",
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
  cta: "Let me test it for free",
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
