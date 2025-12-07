// Chat demo constants and configuration
// Moved from landing/constants.js for better organization

// Mock asset library for filtering
export const ASSET_LIBRARY = [
  "PrimaryLogo",
  "JanuaryPromo",
  "JanuaryPromo2",
  "DealOfTheWeekBanner",
  "DecemberLogoChange",
  "DoneBanner",
  "DecemberPromo",
  "DealsDailyAd",
  "ProductShot",
  "TeamPhoto",
  "HeroImage",
  "SummerSale",
  "WinterCampaign",
  "BlackFridayAd",
  "NewYearBanner",
];

// Branding options (simpler, fixed list)
export const BRANDING_OPTIONS = ["BrandColours", "BrandVoice", "BrandGoals"];

// Enhanced prompts with @ and # references
// type: 'asset' for @, 'branding' for #, 'simple' for plain text
export const CHAT_PROMPTS = [
  // 1. Normal
  {
    type: "simple",
    text: "optimize my current Facebook ads...",
  },
  // 2. Normal
  {
    type: "simple",
    text: "find me an email list for potential customers...",
  },
  // 3. Asset @
  {
    type: "asset",
    beforeRef: "create a Facebook ad using ",
    refTrigger: "@",
    filterSequence: ["D", "De", "Dec"],
    selectedAsset: "DecemberPromo",
    afterRef: " for the holidays...",
  },
  // 4. Normal
  {
    type: "simple",
    text: "research my target market demographics...",
  },
  // 5. Branding #
  {
    type: "branding",
    beforeRef: "analyze if my ",
    refTrigger: "#",
    selectedBranding: "BrandVoice",
    afterRef: " stands out from competitors...",
  },
  // 6. Asset @
  {
    type: "asset",
    beforeRef: "generate email copy featuring ",
    refTrigger: "@",
    filterSequence: ["P", "Pr", "Pro"],
    selectedAsset: "ProductShot",
    afterRef: " for our newsletter...",
  },
  // 7. Normal
  {
    type: "simple",
    text: "create a content calendar for next month...",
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

// Max assets to show in dropdown (matches branding which has 3 options)
export const MAX_ASSET_OPTIONS = 2;
