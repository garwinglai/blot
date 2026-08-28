/**
 * The two ways a campaign gets built, named once.
 *
 * ⚠️ THE SECOND OPTION IS NOT A LESSER ONE, AND THE COPY MUST NOT IMPLY IT IS.
 * It exists for the advertiser who has run campaigns in Ads Manager and does
 * not yet want to hand the whole thing over. Framing it as "the manual fallback"
 * would tell exactly that person they picked the wrong product. Both options end
 * in the same draft, on the same screen, with Blot in the same chat.
 *
 * TWO SURFACES ASK THIS QUESTION and both read this list: the "+ Campaign"
 * modal (MethodChoiceModal) and the card Blot puts up when the owner asks for a
 * campaign in chat (BuildMethodChoice). One list, so the same fork can never be
 * offered under two different names.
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
