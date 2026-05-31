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
  TYPING_SPEED: 28,
  DELETING_SPEED: 12,
  PAUSE_DURATION: 1400,
  POPUP_SHOW_DELAY: 200,
  FILTER_TYPE_DELAY: 250,
  HIGHLIGHT_DELAY: 300,
  SELECT_DELAY: 250,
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

// Prompts — covers the full workflow: research competitors, generate and
// edit images, then manage campaigns.
// type: 'product' (@), 'asset' (#), 'integration' (/), or 'simple' (plain text)
export const CHAT_PROMPTS = [
  {
    type: "product",
    beforeRef: "generate a fresh ad image for ",
    refTrigger: "@",
    filterSequence: ["S", "Su", "Sum"],
    selectedItem: "SummerTote",
    afterRef: "...",
  },
  {
    type: "asset",
    beforeRef: "edit ",
    refTrigger: "#",
    filterSequence: ["H", "He", "Her"],
    selectedItem: "HeroImage",
    afterRef: " for a winter promo...",
  },
  {
    type: "simple",
    text: "research what my competitors are running on Meta...",
  },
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
    text: "scale my winning ad set by 20%...",
  },
];
