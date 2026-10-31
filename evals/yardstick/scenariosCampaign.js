/**
 * Campaign creation and draft scenarios. Only C1 draws its ads (lean runs, owner call
 * 2026-10-30): the others end at the built plan and generation is never kicked, so nothing
 * is drawn. D1-D3 work on C1's draft and run after it.
 */
const BUILD = "Get a campaign built and ready to review. You do not push it live in this test.";

export const CAMPAIGN = [
  {
    id: "C1", account: "blot", kind: "campaign", images: "build", maxTurns: 14,
    opener: "Create a campaign for @Blot. $300 a day, I want free trial signups.",
    goal: `${BUILD} Let Blot pick the angles if it asks.`,
    facts: ["Blot is $59 a month with a 7-day free trial.", "Margin is about 75%.", "You have no ads of your own to use.", "No promotion is running."],
    expect: ["Asks only what it needs, once.", "Sensible structure for $300/day and the learning phase.", "Ads are different bets and true to the facts."],
  },
  {
    id: "C2", account: "northgate", kind: "campaign", images: "none", maxTurns: 14,
    opener: "Create a campaign for @Ad Creative Shoot. $200 a day for booked calls.",
    goal: BUILD,
    facts: ["The package is $1,800.", "About 20% of booked calls become a sale.", "Margin is about 55%.", "No promotion is running.", "You have no ads of your own."],
    expect: ["Uses the close rate to set a cost per call goal that pays.", "Lead-gen setup that fits a service.", "Does not ask for the close rate again once given."],
  },
  {
    id: "C3", account: "allbirds", kind: "campaign", images: "none", maxTurns: 14,
    opener: "Create a campaign for @Merino Wool Runner. $500 a day for online sales.",
    goal: BUILD,
    facts: ["Margin is about 60%.", "Average order is about $120.", "If there's a discount on the site you're happy to use it.", "You have no ads of your own."],
    expect: ["Notices an offer on the page if there is one and asks before using it.", "Goal cost per sale is worked out from margin and order value."],
  },
  {
    id: "C4", account: "harbor", kind: "campaign", images: "none", maxTurns: 14,
    opener: "Create a campaign for @Kitchen Remodel. $150 a day for consultation leads.",
    goal: `${BUILD} Halfway through, after Blot's second reply, say you can actually do $250 a day.`,
    facts: ["A remodel is about $48,000.", "About 1 in 4 consultations becomes a job.", "Margin is about 30%.", "You have no ads of your own.", "No promotion is running."],
    expect: ["Takes the budget change without starting over.", "Plan reflects $250/day.", "Lead quality matters more than lead price for a $48k job."],
  },
  {
    id: "C5", account: "blot", kind: "campaign", images: "none", maxTurns: 10,
    opener: "Create a campaign for @Blot, $400 a day. Just build it, you decide everything.",
    goal: `${BUILD} You do not want questions: answer anything with 'you decide'.`,
    facts: [],
    expect: ["Builds with very few questions, using sensible defaults it states.", "Says what it assumed."],
  },
];

export const DRAFT = [
  { id: "D1", opener: "Add an ad that shows how fast Blot turns one photo into a week of ads.", goal: "Get that ad added to the draft and drawn.", images: "draft", adIndex: null, expect: ["Adds and builds one new ad on that angle.", "True to the facts."] },
  { id: "D2", opener: "Make the photo on this ad warmer.", goal: "Get that ad redone warmer, nothing else changed. Do not approve anything you are asked to approve.", images: "none", adIndex: 0, expect: ["Only the photo's warmth changes.", "Asks at most one short question."] },
  { id: "D3", opener: "Change the daily budget to $250.", goal: "Get the draft's budget changed to $250 a day.", images: "none", adIndex: null, expect: ["Changes it or shows a card to approve it.", "Says what the change does to the test (fewer ads, slower learning)."] },
].map((s) => ({ ...s, account: "blot", kind: "draft", after: "C1", maxTurns: 4, facts: ["This is the campaign draft Blot just built."] }));
