// Chat demo constants and configuration
// Moved from landing/constants.js for better organization

// Mock asset library for filtering
export const ASSET_LIBRARY = [
  "PrimaryLogo",
  "HeroImage",
  "ProductShot",
  "TeamPhoto",
  "SummerSale",
  "WinterCampaign",
  "BlackFridayAd",
  "NewYearBanner",
];

// Integration options for / mentions
export const INTEGRATION_OPTIONS = ["Figma", "Google", "Meta"];

// Enhanced prompts with @ and / references
// type: 'asset' for @, 'integration' for /, 'simple' for plain text
// Prompts 0 and 2 use /Figma to showcase shimmer effect on load
export const CHAT_PROMPTS = [
  // 0. Integration / - Figma (first to showcase shimmer)
  {
    type: "integration",
    beforeRef: "export my ad designs to ",
    refTrigger: "/",
    filterSequence: ["F", "Fi", "Fig"],
    selectedIntegration: "Figma",
    afterRef: " for team review...",
  },
  // 1. Asset @ - Image gen
  {
    type: "asset",
    beforeRef: "create a Facebook ad using ",
    refTrigger: "@",
    filterSequence: ["H", "He", "Her"],
    selectedAsset: "HeroImage",
    afterRef: " for our summer sale...",
  },
  // 2. Integration / - Figma (third position to showcase shimmer again)
  {
    type: "integration",
    beforeRef: "sync my campaign assets with ",
    refTrigger: "/",
    filterSequence: ["F", "Fi", "Fig"],
    selectedIntegration: "Figma",
    afterRef: " for the design team...",
  },
  // 3. Simple - Lead scraping
  {
    type: "simple",
    text: "find me leads for SaaS founders in San Francisco...",
  },
  // 4. Asset @ - Image gen
  {
    type: "asset",
    beforeRef: "generate an Instagram story with ",
    refTrigger: "@",
    filterSequence: ["P", "Pr", "Pro"],
    selectedAsset: "ProductShot",
    afterRef: " for our new launch...",
  },
  // 5. Simple - Lead scraping
  {
    type: "simple",
    text: "scrape decision makers at e-commerce companies...",
  },
  // 6. Integration / - Meta
  {
    type: "integration",
    beforeRef: "push this campaign to ",
    refTrigger: "/",
    filterSequence: ["M", "Me", "Met"],
    selectedIntegration: "Meta",
    afterRef: " Ads Manager...",
  },
  // 7. Simple - Lead scraping
  {
    type: "simple",
    text: "get me marketing directors at Series A startups...",
  },
];

// Animation timing configuration
export const TYPING_CONFIG = {
  TYPING_SPEED: 50,
  DELETING_SPEED: 25,
  PAUSE_DURATION: 2000,
  POPUP_SHOW_DELAY: 300,
  FILTER_TYPE_DELAY: 400,
  HIGHLIGHT_DELAY: 500,
  SELECT_DELAY: 400,
};

// Animation phases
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

// Max assets/integrations to show in dropdown
export const MAX_ASSET_OPTIONS = 2;
export const MAX_INTEGRATION_OPTIONS = 2;
