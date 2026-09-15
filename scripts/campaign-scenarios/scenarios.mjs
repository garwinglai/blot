/**
 * Owners to play. Each step lists what the owner says, in order, when Blot is on that
 * step; a step that runs out falls back to the tap a real owner would make. GO taps the
 * go tab in Blot's last message, CONTINUE taps "Continue without these". The run stops
 * before approving the shots, because approval starts paid image generation.
 *
 * `expect` is checked against what was saved when the run ends. `serial` marks a run that
 * saves the account's lifetime value, which every run on that account shares: those go one
 * at a time, and everything else runs at once.
 */
export const GO = "<go tab>";
export const CONTINUE = "<continue without>";

const BLOT = { email: "garwing@blot.dev", productId: "5791ddc2-c3a1-42fe-a69a-428f15ddca5d", title: "Blot", priceCents: 5900 };
/** Its scenarios save margin and product type, so each run gets its own copy of the product. */
const ALLBIRDS = { email: "research-e2e@blot.dev", productId: "ac828aaa-6113-4046-8ca7-d20de5be2cbe", title: "Merino Wool Runner", priceCents: 9800, cloneProduct: true };
/** Made by seedServiceAccount.mjs. */
const STUDIO = { email: "service-e2e@blot.dev", productId: "72a4f619-4de5-44be-9b41-666956a6143c", title: "Ad Creative Shoot", priceCents: 180000 };

export const SCENARIOS = [
  {
    name: "answers-together", account: BLOT, serial: true,
    says: { intake: ["$50/day free trial signups"], gaps: ["About 1 in 10 trials become paying, they stay around 8 months, and send them to the website"], strategy: [GO], creatives: [GO] },
    expect: { ltvCents: 47200, closeRatePct: 10, noContinueWithout: true, leadDestination: "WEBSITE" },
  },
  {
    name: "destination-tap", account: BLOT,
    says: { intake: ["$50/day for signups"], gaps: ["Use an Instant Form", CONTINUE], strategy: [GO], creatives: [GO] },
    expect: { leadDestination: "INSTANT_FORM" },
  },
  {
    name: "late-answers", account: BLOT, serial: true,
    says: { intake: ["$50/day free trial signups"], gaps: [CONTINUE], strategy: ["my LTV is about 3 months", "I'd say every 10 we have 1", GO], creatives: [GO] },
    expect: { ltvCents: 17700, closeRatePct: 10, strategyRevised: true },
  },
  {
    name: "partial-then-skip", account: BLOT,
    says: { intake: ["$50 a day, I want trial signups"], gaps: ["1 in 10 convert, skip the rest"], strategy: [GO], creatives: [GO] },
    expect: { closeRatePct: 10, gapsMessages: 1 },
  },
  {
    name: "you-pick", account: BLOT,
    says: { intake: ["not sure, you pick the budget and the goal"], gaps: [CONTINUE], strategy: ["why that budget?", GO], creatives: [GO] },
    expect: {},
  },
  {
    name: "pushback", account: BLOT, serial: true,
    says: { intake: ["$1,500 a month, more paying subscribers"], gaps: ["about 20% convert and they stay a year"], strategy: ["Can we do $100 a day and only 2 ads?", GO], creatives: ["Make ad 1 brighter, less dark", GO] },
    expect: { ltvCents: 70800, strategyRevised: true },
  },
  {
    name: "off-topic-and-ambiguous", account: BLOT, serial: true,
    says: { intake: ["what's a good cost per signup for SaaS?", "$75/day, trial signups"], gaps: ["6", CONTINUE], strategy: [GO], creatives: [GO] },
    expect: {},
  },
  {
    name: "physical-many-gaps", account: ALLBIRDS,
    says: { intake: ["$300/day, more online sales"], gaps: ["It's a physical product and our margin is about 55%", CONTINUE], strategy: [GO], creatives: [GO] },
    expect: { marginPct: 55, productType: "physical_product" },
  },
  {
    name: "physical-unit-cost-done", account: ALLBIRDS,
    says: { intake: ["$200 a day for sales"], gaps: ["each pair costs us $30 to make, it's a physical product", "done"], strategy: ["why not more ads?", GO], creatives: [GO] },
    expect: { marginPct: 69, productType: "physical_product" },
  },
  {
    name: "service-close-rate", account: STUDIO,
    says: { intake: ["$150 a day, more booked calls"], gaps: ["we close about 1 in 4 calls", CONTINUE], strategy: [GO], creatives: [GO] },
    expect: { closeRatePct: 25 },
  },
  {
    name: "service-lead-worth", account: STUDIO,
    says: { intake: ["$300/day for leads"], gaps: ["a booked call is worth about $400 to us, skip the rest"], strategy: ["how many calls will I get?", GO], creatives: [GO] },
    expect: { leadValueCents: 40000 },
  },
];
