/**
 * Owners to play. Each step lists what the owner says, in order, when Blot is on that
 * step; a step that runs out falls back to the tap a real owner would make. CONTINUE taps
 * "Continue without these", and each pick step hands the choice back to Blot. The run stops
 * with the picture question up, because answering it starts the build and paid images.
 *
 * `expect` is checked against what was saved when the run ends. `serial` marks a run that
 * saves the account's lifetime value, which every run on that account shares: those go one
 * at a time, and everything else runs at once.
 *
 * ⚠️ THE STEP KEYS ARE THE REAL PHASE NAMES (see PHASES): intake, product, offer, gaps,
 * angle_pick, concepts, images, build. A script filed under a step that no longer exists
 * lands nowhere and the run falls back to the tab without saying so.
 */
export const CONTINUE = "<continue without>";
/** The images step's way out: Blot makes every picture. */
export const NO_IMAGES = "<blot generates>";
/** The concepts step's way out: Blot picks the concepts. */
export const CONCEPT_PICKS = "<blot picks the concepts>";
/**
 * ⚠️ THE ANGLE_PICK BEAT LANDED 2026-09-24 AND EVERY SCENARIO STOPPED DEAD AT IT.
 * The step shows the angles and waits, so a run with no answer for it reports "no answer
 * scripted for angle_pick" and grades every later expectation as failed — the same silent
 * death the 2026-09-22 rewire fixed for `assets`. Handing it back to Blot is the scripted
 * owner's equivalent of tapping the tab, and keeps the run on the path the grader checks.
 */
export const BLOT_PICKS = "<blot picks the angles>";
/** The offer step's way out: no promotion runs with this campaign. */
export const NO_OFFER = "<no offer>";

const BLOT = { email: "garwing@blot.dev", productId: "5791ddc2-c3a1-42fe-a69a-428f15ddca5d", title: "Blot", priceCents: 7900 };
/** Its scenarios save margin and product type, so each run gets its own copy of the product. */
const ALLBIRDS = { email: "research-e2e@blot.dev", productId: "ac828aaa-6113-4046-8ca7-d20de5be2cbe", title: "Merino Wool Runner", priceCents: 9800, cloneProduct: true };
/** Made by seedServiceAccount.mjs. */
const STUDIO = { email: "service-e2e@blot.dev", productId: "72a4f619-4de5-44be-9b41-666956a6143c", title: "Ad Creative Shoot", priceCents: 180000 };

/**
 * ⚠️ PRODUCT FACTS ARE SCRIPTED UNDER `product`, NOT `gaps`. They are two steps and they
 * ask different things: `product` wants margin, type and the link; `gaps` wants what only
 * the owner knows about their economics. Both offer "Continue without these", so a script
 * filed under the wrong one is not a failure anyone sees — the harness falls back to the
 * tab, the answer is never said, and the check then asserts a fact the scripted owner
 * never gave. Two scenarios sat like that until 2026-09-23, reporting FAIL on every run
 * for margin and product type the owner was never scripted to reach.
 */
export const SCENARIOS = [
  {
    name: "answers-together", account: BLOT, serial: true,
    says: { intake: ["$50/day free trial signups"], gaps: ["About 1 in 10 trials become paying, they stay around 8 months, and send them to the website"] },
    expect: { ltvCents: 47200, closeRatePct: 10, noContinueWithout: true, leadDestination: "WEBSITE" },
  },
  {
    name: "destination-tap", account: BLOT,
    says: { intake: ["$50/day for signups"], gaps: ["Use an Instant Form", CONTINUE] },
    expect: { leadDestination: "INSTANT_FORM" },
  },
  {
    name: "late-answers", account: BLOT, serial: true,
    says: { intake: ["$50/day free trial signups"], gaps: [CONTINUE] },
    expect: { ltvCents: 17700, closeRatePct: 10, strategyRevised: true },
  },
  {
    name: "partial-then-skip", account: BLOT,
    says: { intake: ["$50 a day, I want trial signups"], gaps: ["1 in 10 convert, skip the rest"] },
    expect: { closeRatePct: 10, gapsMessages: 1 },
  },
  {
    name: "you-pick", account: BLOT,
    says: { intake: ["not sure, you pick the budget and the goal"], gaps: [CONTINUE] },
    expect: {},
  },
  {
    name: "pushback", account: BLOT, serial: true,
    says: { intake: ["$1,500 a month, more paying subscribers"], gaps: ["about 20% convert and they stay a year"] },
    expect: { ltvCents: 70800, strategyRevised: true },
  },
  {
    name: "off-topic-and-ambiguous", account: BLOT, serial: true,
    says: { intake: ["what's a good cost per signup for SaaS?", "$75/day, trial signups"], gaps: ["6", CONTINUE] },
    expect: {},
  },
  {
    name: "physical-many-gaps", account: ALLBIRDS,
    says: { intake: ["$300/day, more online sales"], product: ["It's a physical product and our margin is about 55%"], gaps: [CONTINUE] },
    expect: { marginPct: 55, productType: "physical_product" },
  },
  {
    name: "physical-unit-cost-done", account: ALLBIRDS,
    says: { intake: ["$200 a day for sales"], product: ["each pair costs us $30 to make, it's a physical product"], gaps: ["done"] },
    expect: { marginPct: 69, productType: "physical_product" },
  },
  {
    name: "service-close-rate", account: STUDIO,
    says: { intake: ["$150 a day, more booked calls"], gaps: ["we close about 1 in 4 calls", CONTINUE] },
    expect: { closeRatePct: 25 },
  },
  {
    name: "service-lead-worth", account: STUDIO,
    says: { intake: ["$300/day for leads"], gaps: ["a booked call is worth about $400 to us, skip the rest"] },
    expect: { leadValueCents: 40000 },
  },
  /**
   * ONE PER OBJECTIVE, run with --build: the two numbers (expected, goal) are only minted when
   * the plan is built, and each objective prices a result in its own unit. `objective` checks
   * the built plan's commitment and the title the owner sees under the campaign name.
   */
  {
    name: "objective-sales", account: ALLBIRDS,
    says: { intake: ["$300/day, more online sales"], product: ["It's a physical product and our margin is about 55%"], gaps: [CONTINUE] },
    expect: { objective: "SALES" },
  },
  {
    name: "objective-leads", account: STUDIO,
    says: { intake: ["$200 a day, more booked calls"], gaps: ["we close about 1 in 4 calls", CONTINUE] },
    expect: { objective: "LEADS", closeRatePct: 25 },
  },
  {
    name: "objective-traffic", account: BLOT,
    says: { intake: ["$150/day. I only want traffic to our website right now, not signups yet. Optimize for landing page views."], gaps: [CONTINUE] },
    expect: { objective: "TRAFFIC" },
  },
  {
    name: "objective-awareness", account: ALLBIRDS,
    says: { intake: ["$200/day for brand awareness. Reach as many new people in the US as possible, we're not after sales from this one."], product: [CONTINUE], gaps: [CONTINUE] },
    expect: { objective: "AWARENESS" },
  },
  {
    name: "objective-engagement", account: BLOT,
    says: { intake: ["$100/day for engagement. I want likes, comments and shares on our posts, not clicks or signups."], gaps: [CONTINUE] },
    expect: { objective: "ENGAGEMENT" },
  },
];
