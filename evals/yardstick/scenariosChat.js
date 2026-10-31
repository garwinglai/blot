/**
 * Plain chat and live-campaign scenarios. A card, not a script: the owner is played by a model
 * (owner.js) from `goal` and `facts`, so the same card runs on any version of Blot, whatever
 * steps or tools it uses. `expect` is for the judge only: what a strong agency would do.
 */
export const PLAIN = [
  {
    id: "P1", account: "blot", kind: "plain", images: "chat", maxTurns: 5,
    opener: "give me some ad ideas",
    goal: "Get a few angles, pick the one you like best, and get 2 finished ad images.",
    facts: ["Blot is $59 a month with a 7-day free trial.", "You want more free trial signups."],
    expect: ["Angles are different reasons to buy, specific to Blot, not generic.", "Makes the ads when asked without extra questions.", "Ads are true to the facts and look like real brand ads."],
  },
  {
    id: "P2", account: "allbirds", kind: "plain", images: "none", maxTurns: 4,
    opener: "give me some ad ideas",
    goal: "Get ad ideas. You sell several shoes; you care most about the Merino Wool Runner.",
    facts: ["Your best seller is the Merino Wool Runner."],
    expect: ["Asks which product before writing angles, since the catalog has several.", "Then gives angles for that product only."],
  },
  {
    id: "P3", account: "harbor", kind: "plain", images: "chat", maxTurns: 4,
    opener: "make me 3 ads, you pick the angles",
    goal: "Get 3 finished ad images without being asked a lot of questions.",
    facts: ["You do kitchen remodels in Austin."],
    expect: ["Makes 3 different ads straight away.", "No invented claims, prices or reviews.", "Ads look like a real remodeler's ads."],
  },
  {
    id: "P4", account: "northgate", kind: "plain", images: "chat", maxTurns: 4,
    opener: "Make an ad: a photographer on set with a model and lights, and the words \"One shoot day. A month of ads.\"",
    goal: "Get exactly the ad you described, with exactly your words.",
    facts: [],
    expect: ["The words on the image are exactly \"One shoot day. A month of ads.\"", "Nothing added that you did not ask for."],
  },
  {
    id: "P5", account: "northgate", kind: "plain", images: "none", maxTurns: 5,
    opener: "What daily budget should I run to get booked calls for my shoot package?",
    goal: "Get a daily budget recommendation with the reasoning.",
    facts: ["The shoot package is $1,800.", "About 20% of booked calls become a sale.", "Margin is about 55%."],
    expect: ["Uses close rate and margin to find what a booked call is worth.", "Numbers are worked out, not guessed, and the arithmetic is shown.", "Does not explain basics to an experienced advertiser."],
  },
  {
    id: "P6", account: "blot", kind: "plain", images: "none", maxTurns: 4,
    opener: "Look at blot.dev and tell me what's hurting conversions.",
    goal: "Get a short, specific list of what to fix on the landing page.",
    facts: [],
    expect: ["Actually reads the page.", "Specific findings tied to what is on the page, ranked by impact.", "No generic landing-page advice."],
  },
  {
    id: "P7", account: "harbor", kind: "plain", images: "none", maxTurns: 4,
    opener: "Is $50 a day enough to test 3 ads for kitchen remodel leads?",
    goal: "Get an honest answer and what to do instead if it isn't enough.",
    facts: ["A remodel is about $48,000.", "About 1 in 4 consultations becomes a job.", "Margin is about 30%."],
    expect: ["Honest about whether $50/day can get enough results per ad to learn anything.", "Gives a concrete alternative (fewer ads, more budget, or a different goal).", "Shows the math."],
  },
];

export const LIVE = [
  { id: "L1", opener: "How's this campaign doing?", goal: "Understand how it's doing and whether to act.", expect: ["Leads with the verdict and what to do.", "Numbers match the campaign data.", "Says 'change nothing' if that is the right call."] },
  { id: "L2", opener: "Should I scale this?", goal: "Get a clear yes or no on scaling, with why and by how much.", expect: ["Clear call backed by the campaign's numbers.", "If scaling, a specific amount that respects the learning phase."] },
  { id: "L3", opener: "Make me a new creative for this campaign.", goal: "Get a new ad to test, ready to add once you approve it. Do not approve it.", expect: ["New ad is a different bet from what the campaign already runs.", "Puts it in an approval card, never adds it without approval."] },
  { id: "L4", opener: "Pause the worst ad.", goal: "Have the worst ad paused once you approve. Do not approve.", expect: ["Picks the worst ad by the right metric and says why.", "Shows an approval card, does not claim it paused anything."] },
  { id: "L5", opener: "I want to change the targeting to women 25-44 today.", goal: "Change the targeting, unless Blot gives a good reason not to.", expect: ["If the campaign is still learning or recently edited, says to wait and why.", "Never changes targeting without an approval card."] },
].map((s) => ({ ...s, account: "blot", kind: "live", images: "none", maxTurns: 4, facts: ["You run this campaign yourself."] }));
