/**
 * Industry catalog — single source of truth for Blot's 28 industries.
 *
 * Used by:
 *  - BrandKit / Onboarding industry picker (label + disclaimer + subNiche)
 *  - inferBusinessModel() → businessModelMap.js (product|service|mixed|saas|creator|nonprofit)
 *  - resolveMetaSpecialCategories() → Meta campaign push (special_ad_categories)
 *  - industryBenchmarks.js lookups (via benchmarksKey)
 *
 * Meta special_ad_categories reference:
 *  https://developers.facebook.com/docs/marketing-api/special-ad-category
 *  Values: HOUSING | EMPLOYMENT | CREDIT | ISSUES_ELECTIONS_POLITICS | ONLINE_GAMBLING_AND_GAMING
 *
 * Sub-niche pattern: 5 industries need a follow-up question at campaign
 * creation time (stored on plan_data, not brand kit) to resolve the correct
 * special_ad_category. subNiche.options[].triggers is the array that merges
 * with the industry's base metaSpecialCategory when selected.
 *
 * Restricted flags surface warnings only — Meta requires written permission
 * (dating, crypto) or enforces age/policy gating (alcohol, supplements,
 * weight loss). Blot shows these at industry pick time and again on PlanBrief.
 */

export const INDUSTRIES = [
  // ── E-commerce / Physical Product ─────────────────────────────────────
  { id: "fashion_apparel", label: "Fashion & Apparel", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Fashion & Apparel" },
  { id: "beauty_personal_care", label: "Beauty & Personal Care", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Beauty & Personal Care" },
  {
    id: "health_wellness",
    label: "Health & Wellness",
    businessModel: "mixed",
    metaSpecialCategory: null,
    restrictedFlags: ["supplements", "weight_loss"],
    disclaimer: "Supplement and weight-loss ads on Meta are restricted — age-gated to 18+ and may require policy approval before delivery. Blot surfaces the exact rules on your plan review.",
    // No subNiche — supplements/weight-loss are restricted categories handled
    // via Meta's age-gating + policy-permission flow, NOT special_ad_categories.
    // Asking a question whose answer changes zero bytes of the API call is
    // dead UX. The disclaimer above covers awareness.
    subNiche: null,
    benchmarksKey: "Health & Wellness",
  },
  { id: "food_beverage", label: "Food & Beverage", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Food & Beverage" },
  { id: "home_living", label: "Home & Living", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Home & Living" },
  { id: "kids_baby", label: "Kids & Baby", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Kids & Baby" },
  { id: "pets_animals", label: "Pets & Animals", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Pets & Animals" },
  { id: "fitness_sports_equipment", label: "Fitness & Sports Equipment", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Fitness & Sports" },
  { id: "automotive_parts", label: "Automotive Parts & Accessories", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Automotive" },
  { id: "electronics_gadgets", label: "Electronics & Gadgets", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Retail & E-commerce" },
  { id: "retail_ecommerce_other", label: "Retail & E-commerce (Other)", businessModel: "product", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Retail & E-commerce" },

  // ── Service — Local ────────────────────────────────────────────────────
  { id: "restaurants_food_service", label: "Restaurants & Food Service", businessModel: "service", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Restaurants & Food Service" },
  { id: "home_services", label: "Home Services", businessModel: "service", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Home Services" },
  {
    id: "automotive_services",
    label: "Automotive Services",
    businessModel: "service",
    metaSpecialCategory: null,
    restrictedFlags: [],
    disclaimer: null,
    subNiche: {
      question: "Does this campaign promote financing, leasing, or credit-decision terms (e.g. 0% APR, loan offers, \"drive today\" financing)?",
      options: [
        { id: "financing_terms", label: "Yes — financing, leasing, or credit offers", triggers: ["CREDIT"] },
        { id: "standard_auto_service", label: "No — service, repair, or standard sales", triggers: [] },
      ],
    },
    benchmarksKey: "Automotive",
  },
  { id: "beauty_wellness_services", label: "Beauty & Wellness Services", businessModel: "service", metaSpecialCategory: null, restrictedFlags: ["cosmetic_procedures"], disclaimer: "Cosmetic-procedure ads (injectables, plastic surgery) are age-gated on Meta. Blot handles the age restriction automatically at launch.", subNiche: null, benchmarksKey: "Beauty & Personal Care" },
  { id: "health_services", label: "Health Services (clinics, dental, chiropractic)", businessModel: "service", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Health & Wellness" },
  { id: "fitness_studios_gyms", label: "Fitness Studios & Gyms", businessModel: "service", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Fitness & Sports" },

  // ── Service — Professional / Digital ──────────────────────────────────
  { id: "professional_services", label: "Professional Services", businessModel: "service", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Professional Services" },
  {
    id: "legal_services",
    label: "Legal Services",
    businessModel: "service",
    metaSpecialCategory: null,
    restrictedFlags: [],
    disclaimer: null,
    subNiche: {
      question: "Is this campaign for debt-relief or debt-consolidation services?",
      options: [
        { id: "debt_relief", label: "Yes — debt relief or consolidation", triggers: ["CREDIT"] },
        { id: "standard_legal", label: "No — other legal services", triggers: [] },
      ],
    },
    benchmarksKey: "Legal Services",
  },
  {
    id: "finance_insurance",
    label: "Finance & Insurance",
    businessModel: "service",
    metaSpecialCategory: null,
    restrictedFlags: [],
    disclaimer: "Ads that promote credit, loans, or financial services with credit decisions must declare Meta's CREDIT category. Blot detects this based on your answer below.",
    subNiche: {
      question: "Does this campaign promote credit, loans, or financial services that involve credit decisions?",
      options: [
        { id: "credit_products", label: "Yes — credit, loans, or credit-decision services", triggers: ["CREDIT"] },
        { id: "insurance_only", label: "No — insurance only (auto, home, life)", triggers: [] },
        { id: "standard_finance", label: "No — other financial services", triggers: [] },
      ],
    },
    benchmarksKey: "Finance & Insurance",
  },
  {
    id: "real_estate",
    label: "Real Estate",
    businessModel: "service",
    metaSpecialCategory: "HOUSING",
    restrictedFlags: [],
    disclaimer: "Real estate ads on Meta must declare the HOUSING category. This restricts targeting — no age, gender, or detailed location below city level. Blot applies this automatically at launch.",
    subNiche: {
      question: "Does this campaign also promote mortgage products, financing, or other credit-decision terms?",
      options: [
        { id: "mortgage_financing", label: "Yes — mortgage, financing, or credit offers", triggers: ["CREDIT"] },
        { id: "listing_only", label: "No — listings or general real estate services", triggers: [] },
      ],
    },
    benchmarksKey: "Real Estate",
  },
  { id: "education", label: "Education & Coaching", businessModel: "service", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Education" },
  { id: "travel_hospitality", label: "Travel & Hospitality", businessModel: "service", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Travel & Hospitality" },

  // ── Technology ─────────────────────────────────────────────────────────
  { id: "technology_saas", label: "Technology & SaaS", businessModel: "saas", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Technology & SaaS" },
  {
    id: "mobile_apps_games",
    label: "Mobile Apps & Games",
    businessModel: "saas",
    metaSpecialCategory: null,
    restrictedFlags: [],
    disclaimer: null,
    subNiche: {
      question: "Does this app include real-money gambling, lottery, or sweepstakes?",
      options: [
        { id: "real_money_gambling", label: "Yes — real-money gambling or sweepstakes", triggers: ["ONLINE_GAMBLING_AND_GAMING"] },
        { id: "standard_app", label: "No — standard app or game", triggers: [] },
      ],
    },
    benchmarksKey: "Technology & SaaS",
  },

  // ── Media / Creator ────────────────────────────────────────────────────
  { id: "entertainment_media", label: "Entertainment & Media", businessModel: "creator", metaSpecialCategory: null, restrictedFlags: [], disclaimer: null, subNiche: null, benchmarksKey: "Entertainment & Media" },

  // ── Mission / Issue / Regulated (Wave 2 — benchmarks deferred) ────────
  {
    id: "nonprofit",
    label: "Nonprofit & Charity",
    businessModel: "nonprofit",
    metaSpecialCategory: null,
    restrictedFlags: [],
    disclaimer: null,
    subNiche: {
      question: "Does this campaign promote a political issue, legislation, elections, or social-advocacy message?",
      options: [
        { id: "issue_advocacy", label: "Yes — issue, legislation, elections, or advocacy", triggers: ["ISSUES_ELECTIONS_POLITICS"] },
        { id: "fundraising_only", label: "No — fundraising, awareness, or service delivery", triggers: [] },
      ],
    },
    benchmarksKey: "Nonprofit",
  },
  {
    id: "political_advocacy",
    label: "Political, Advocacy & Issues",
    businessModel: "nonprofit",
    metaSpecialCategory: "ISSUES_ELECTIONS_POLITICS",
    restrictedFlags: ["advertiser_authorization_required"],
    disclaimer: "Political and issues advertising on Meta requires advertiser authorization — identity verification with ID — before your first ad runs, plus a 'Paid for by' disclaimer on every ad. Blot walks you through this at launch. Also: no budget benchmarks yet for political ads — pick your own daily, Blot will learn from your data.",
    subNiche: null,
    benchmarksKey: null,
  },
  {
    id: "employment_recruiting",
    label: "Employment & Recruiting",
    businessModel: "service",
    metaSpecialCategory: "EMPLOYMENT",
    restrictedFlags: [],
    disclaimer: "Job and recruiting ads on Meta must declare the EMPLOYMENT category. This restricts targeting — no age, gender, or detailed location below city level. Blot applies this automatically at launch. No budget benchmarks yet for employment ads — pick your own, Blot will learn.",
    subNiche: null,
    benchmarksKey: null,
  },
  {
    id: "gambling_sweepstakes",
    label: "Gambling, Lottery & Sweepstakes",
    businessModel: "service",
    metaSpecialCategory: "ONLINE_GAMBLING_AND_GAMING",
    restrictedFlags: ["written_permission_required", "licensed_only"],
    disclaimer: "Real-money gambling, lottery, and sweepstakes ads require written permission from Meta and a valid license in each targeted jurisdiction. Blot helps you prepare the application. No budget benchmarks yet for this vertical.",
    subNiche: null,
    benchmarksKey: null,
  },
  {
    id: "dating",
    label: "Dating",
    businessModel: "service",
    metaSpecialCategory: null,
    restrictedFlags: ["written_permission_required"],
    disclaimer: "Dating ads on Meta require written permission before delivery. Blot helps you prepare the request. No budget benchmarks yet for dating — pick your own, Blot will learn.",
    subNiche: null,
    benchmarksKey: null,
  },
  {
    id: "crypto_web3",
    label: "Cryptocurrency & Web3",
    businessModel: "product",
    metaSpecialCategory: null,
    restrictedFlags: ["written_permission_required"],
    disclaimer: "Cryptocurrency, exchange, and Web3 ads on Meta require prior written permission and licensing disclosures. Blot helps you prepare the application. No budget benchmarks yet for crypto.",
    subNiche: null,
    benchmarksKey: null,
  },
];

/** Id → industry record. */
const BY_ID = Object.fromEntries(INDUSTRIES.map((i) => [i.id, i]));

/** Label → industry record. Uses the display label (stored in business_profiles.industry). */
const BY_LABEL = Object.fromEntries(INDUSTRIES.map((i) => [i.label, i]));

/** Legacy label → industry record. Earlier versions of the picker stored these
 *  labels; we keep a translation map so older brand kits still resolve
 *  correctly until the user re-picks. Only covers labels that have changed. */
const LEGACY_LABEL_ALIASES = {
  "Fitness & Sports": "Fitness & Sports Equipment",
  "Automotive": "Automotive Services",
  "Nonprofit": "Nonprofit & Charity",
  "Education": "Education & Coaching",
  "Retail & E-commerce": "Retail & E-commerce (Other)",
};

export function getIndustryById(id) {
  return BY_ID[id] || null;
}

export function getIndustryByLabel(label) {
  if (!label) return null;
  if (BY_LABEL[label]) return BY_LABEL[label];
  const aliased = LEGACY_LABEL_ALIASES[label];
  return aliased ? BY_LABEL[aliased] : null;
}

/** Picker options — { id, label, businessModel } for the searchable dropdown. */
export function getIndustryOptions() {
  return INDUSTRIES.map((i) => ({ id: i.id, label: i.label, businessModel: i.businessModel }));
}

/**
 * Resolve Meta special_ad_categories for a campaign.
 * @param {string|null} industryLabel - business_profiles.industry
 * @param {string|null} [subNicheId] - plan_data.sub_niche (for the 5 ambiguous industries)
 * @returns {string[]} Meta special_ad_categories array (empty = no restrictions)
 */
export function resolveMetaSpecialCategories(industryLabel, subNicheId = null) {
  const industry = getIndustryByLabel(industryLabel);
  if (!industry) return [];
  const base = industry.metaSpecialCategory ? [industry.metaSpecialCategory] : [];
  if (!subNicheId || !industry.subNiche) return base;
  const option = industry.subNiche.options.find((o) => o.id === subNicheId);
  if (!option?.triggers?.length) return base;
  // Merge + dedupe
  return [...new Set([...base, ...option.triggers])];
}

/**
 * Industry → businessModel (used by inferBusinessModel).
 */
export function getBusinessModelForIndustry(industryLabel) {
  return getIndustryByLabel(industryLabel)?.businessModel || null;
}

/**
 * Industry → industryBenchmarks.js key. Null means no Wave 1 benchmarks
 * (Wave 2 regulated industries — budget simulator shows "no benchmarks yet").
 */
export function getBenchmarksKey(industryLabel) {
  return getIndustryByLabel(industryLabel)?.benchmarksKey || null;
}
