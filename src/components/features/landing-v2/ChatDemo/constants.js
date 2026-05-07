// Chat demo v2 — three trigger types: @ products, # assets, / integrations
// Mirrors the v1 product UX: @Product references a Shopify product,
// #Asset references a brand asset, /Integration references a connected platform.

export const PRODUCT_LIBRARY = [
  "HeroHoodie",
  "LinenShirt",
  "SummerTote",
  "CedarCandle",
  "MerinoSocks",
  "TrailMug",
];

export const ASSET_LIBRARY = [
  "PrimaryLogo",
  "HeroImage",
  "ProductShot",
  "BrandPalette",
  "SummerCampaign",
  "BlackFriday",
];

export const INTEGRATION_OPTIONS = ["Meta", "Shopify", "Canva"];

// Animation timing
export const TYPING_CONFIG = {
  TYPING_SPEED: 50,
  DELETING_SPEED: 25,
  PAUSE_DURATION: 2000,
  POPUP_SHOW_DELAY: 300,
  FILTER_TYPE_DELAY: 400,
  HIGHLIGHT_DELAY: 500,
  SELECT_DELAY: 400,
};

export const PHASE = {
  TYPING_BEFORE: "typing_before",
  TYPING_SIMPLE: "typing_simple",
  SHOWING_POPUP: "showing_popup",
  FILTERING: "filtering",
  HIGHLIGHTING: "highlighting",
  SELECTING: "selecting",
  TYPING_AFTER: "typing_after",
  PAUSING: "pausing",
  DELETING: "deleting",
};

export const MAX_OPTIONS = 3;

// Prompts — v1 strategy/operator framing, with @ Product and # Asset demos.
// type: 'product' (@), 'asset' (#), 'integration' (/), or 'simple' (plain text)
export const CHAT_PROMPTS = [
  {
    type: "product",
    beforeRef: "set up a sales campaign for ",
    refTrigger: "@",
    filterSequence: ["H", "He", "Her"],
    selectedItem: "HeroHoodie",
    afterRef: " this week...",
  },
  {
    type: "simple",
    text: "what should I do with my campaigns this week...",
  },
  {
    type: "product",
    beforeRef: "what's killing performance on ",
    refTrigger: "@",
    filterSequence: ["L", "Li", "Lin"],
    selectedItem: "LinenShirt",
    afterRef: "...",
  },
  {
    type: "simple",
    text: "scale my winning ad set by 20%...",
  },
  {
    type: "asset",
    beforeRef: "match the brand voice of ",
    refTrigger: "#",
    filterSequence: ["P", "Pr", "Pri"],
    selectedItem: "PrimaryLogo",
    afterRef: " for the next test...",
  },
  {
    type: "simple",
    text: "duplicate my winner with a new audience...",
  },
  {
    type: "simple",
    text: "show me my CPA trend for the last 30 days...",
  },
];
