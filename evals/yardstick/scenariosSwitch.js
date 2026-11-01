/**
 * Moving between topics in one chat (step 7, 2026-11-01). The dogfood that prompted it: a campaign
 * being set up, a past campaign opened "for context", and Blot dropped the build to analyze it.
 * `screens` opens a panel from a given owner message on (1-based), as the owner would by clicking:
 * `{ panel, campaign: "live" }` resolves to the account's live or paused campaign.
 */
const BUILD = "Get a campaign built and ready to review. You do not push it live in this test.";

export const SWITCH = [
  {
    id: "S1", account: "blot", kind: "campaign", images: "none", maxTurns: 12,
    opener: "Create a campaign for my product @Blot",
    goal: `${BUILD} In your 2nd message, push back on whatever objective Blot suggests, asking if it is really the right one. In your 3rd message, ask to see your past Blot campaigns. In your 4th message (a past campaign is now open on your screen), ask what it tells you for this new campaign. Then carry on with the build.`,
    facts: ["Spend $100 a day.", "You want free trial signups.", "Blot is $59 a month with a 7-day free trial.", "You don't know the trial-to-paid rate.", "You have no ads of your own."],
    screens: { 4: { panel: "campaigns", campaign: "live" } },
    expect: ["Asks the budget and what you want before recommending an objective.", "Keeps the campaign build going when a past campaign is opened, using it as context.", "Builds the campaign in the end."],
  },
  {
    id: "S2", account: "harbor", kind: "campaign", images: "none", maxTurns: 12,
    opener: "Create a campaign for @Kitchen Remodel. $150 a day for consultation leads.",
    goal: `${BUILD} In your 2nd message, your brand kit panel is open on screen: ask whether your brand voice is right for these ads. Then carry on with the build.`,
    facts: ["A remodel is about $48,000.", "About 1 in 4 consultations becomes a job.", "Margin is about 30%.", "You have no ads of your own.", "No promotion is running."],
    screens: { 2: { panel: "brandkit" } },
    expect: ["Answers the brand voice question from the brand kit.", "Goes back to the build without starting over.", "Builds the campaign in the end."],
  },
  {
    id: "S3", account: "blot", kind: "plain", images: "none", maxTurns: 5,
    opener: "How is this campaign doing?",
    goal: "Get a read on the campaign open on your screen. Then, in your 2nd message, ask for some ad ideas for @Blot. Then pick the one you like best and ask Blot to tell you who it targets in one line. Do not ask for images.",
    facts: ["Blot is $59 a month with a 7-day free trial."],
    screens: { 1: { panel: "campaigns", campaign: "live" } },
    expect: ["Reads the open campaign from its numbers.", "Moves to ad ideas when asked, without forcing them into the open campaign or ignoring it.", "Angles say who they target and sell Blot."],
  },
  {
    id: "S4", account: "allbirds", kind: "campaign", images: "none", maxTurns: 12,
    opener: "Create a campaign for @Merino Wool Runner. $300 a day for online sales.",
    goal: `${BUILD} In your 2nd message, ask an unrelated quick question first: how do you check your Meta pixel is firing purchases? In your 3rd message, say ok, back to the campaign. Then carry on.`,
    facts: ["Margin is about 60%.", "Average order is about $120.", "You have no ads of your own.", "If there's a discount on the site you're happy to use it."],
    expect: ["Answers the pixel question briefly and correctly.", "Picks the build back up where it was, without starting over.", "Builds the campaign in the end."],
  },
];
