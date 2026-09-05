/*
 * The four things a new user needs to know, and the panel each one points at.
 *
 * `items` are checklist ids from GettingStartedChecklist/checklistItems.js —
 * the tour doesn't own its own completion state, it renders the checklist's.
 * That's what makes a step tick off here and in the corner pill at once.
 *
 * Each body is kept to a SINGLE line in the step column. The whole page has to
 * fit a laptop screen without scrolling, and a second line here costs 21px
 * four times over. If a step needs more explaining than one line, the panel it
 * points at is the place to explain it.
 */

export const WELCOME_STEPS = [
  {
    n: 1,
    title: "Business context",
    body: "The more Blot knows, the stronger the ads. Start with these three:",
    items: [
      { id: "brand", label: "Brand kit" },
      { id: "products", label: "Products" },
      { id: "assets", label: "Creatives" },
    ],
  },
  {
    n: 2,
    title: "Planning",
    body: "Blot plans the campaign with you and waits for your approval.",
    items: [{ id: "plans", label: "Plans" }],
  },
  {
    n: 3,
    title: "Meta ads and analysis",
    body: "Connect Meta and your campaigns land in Ads, ready to analyze.",
    items: [
      { id: "ads", label: "Ads" },
      { id: "meta", label: "Integrations" },
    ],
  },
  {
    n: 4,
    title: "Competitor ads",
    body: "Name a keyword and Blot pulls your competitors' best ads.",
    items: [{ id: "research", label: "Competitor ads" }],
  },
];

export const CHAT_EXAMPLES = [
  "Create or analyze entire campaigns",
  "Make a single ad image",
  "Research competitor ads",
  "Ask for straight advertising advice",
];
