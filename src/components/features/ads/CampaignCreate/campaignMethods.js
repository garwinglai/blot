/**
 * The two ways a campaign gets built, named once.
 *
 * The second option is not a lesser one, and the copy must not imply it is. It
 * serves the advertiser who has used Ads Manager and does not yet want to hand
 * everything over. Both options end in the same draft, with Blot in the same chat.
 *
 * Two surfaces read this list: the "+ Campaign" modal (MethodChoiceModal) and
 * Blot's card in chat (BuildMethodChoice), so the fork always has one set of names.
 */
export const CAMPAIGN_METHODS = [
  {
    key: "blot",
    label: "Have Blot generate",
    detail: {
      heading: "Have Blot generate",
      body: "You talk it through with Blot in chat — what you're selling, what it's worth, who it's for. Blot picks the objective, sizes the budget, sets the targeting, and writes the ads, explaining each call as it goes. You get a finished draft to review, edit, and launch.",
      goodFor: ["Fastest to a draft", "Strategy decided for you", "Every choice explained"],
    },
  },
  {
    key: "manual",
    label: "You build the campaign, ask Blot for help",
    detail: {
      heading: "You build the campaign, ask Blot for help",
      body: "You fill in the campaign, ad sets, and ads yourself, the way you would in Ads Manager. Blot sits in the chat with your product, brand, and numbers already loaded — ask what to pick, get a recommendation, or hand it the rest to finish. It can see the form as you fill it in.",
      goodFor: ["Familiar if you've used Ads Manager", "You decide every setting", "Ask Blot for recommendations"],
    },
  },
];

/** { blot: "Have Blot generate", manual: "You build the campaign, ..." } */
export const METHOD_LABELS = Object.fromEntries(
  CAMPAIGN_METHODS.map((m) => [m.key, m.label])
);
