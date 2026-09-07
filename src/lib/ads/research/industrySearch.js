/**
 * What the Ad Library search box opens pre-filled with.
 *
 * ⚠️ META HAS NO INDUSTRY FACET, WHICH IS WHY THIS IS A BOX AND NOT A PICKER. The
 * provider takes a keyword, a country, a media type and a status and nothing else
 * (services/scrapeCreators/adLibrary.js). A dropdown of industries implied Meta
 * classified these ads; a text box holding "saas" says exactly what is being
 * searched and lets the owner change it, which is both honest and more useful.
 *
 * ⚠️ THESE ARE NOT THE INDUSTRY LABELS, AND THAT IS THE ENTIRE POINT. Deriving a
 * query from the catalog label produced phrases like "fitness sports equipment"
 * and "automotive parts accessories" — and `search_type=keyword_unordered`
 * matches only ads containing ALL the words, so every extra word narrowed the
 * result set toward nothing. What an advertiser actually writes in an ad is one
 * or two plain words: "gym", "car parts", "pet store". Each entry here is the
 * word a buyer in that industry would type, not the name of the industry.
 *
 * ⚠️ SHORTER IS NOT ALWAYS BETTER — IT IS COMMONER THAT WINS. "supplements"
 * beats "health" because a health-and-wellness advertiser writes the former in
 * ad copy and the latter almost never. When changing one of these, the test is
 * whether the returned brands look like the market (compare against the Ad
 * Library UI for the same phrase), never whether the word reads well here. See
 * project_research_keyword_passthrough.
 */

import { getIndustryByLabel } from "@/playbooks/industriesMeta";

/** Industry id → the phrase an advertiser in it would actually use. */
const SEARCH_TERMS = {
  fashion_apparel: "clothing",
  beauty_personal_care: "skincare",
  health_wellness: "supplements",
  food_beverage: "snacks",
  home_living: "home decor",
  kids_baby: "baby products",
  pets_animals: "pet store",
  fitness_sports_equipment: "fitness gear",
  automotive_parts: "car parts",
  electronics_gadgets: "gadgets",
  retail_ecommerce_other: "online store",

  restaurants_food_service: "restaurant",
  home_services: "home services",
  automotive_services: "auto repair",
  beauty_wellness_services: "med spa",
  health_services: "clinic",
  fitness_studios_gyms: "gym",

  professional_services: "consulting",
  legal_services: "lawyer",
  finance_insurance: "insurance",
  real_estate: "real estate",
  education: "online course",
  travel_hospitality: "travel",

  technology_saas: "saas",
  mobile_apps_games: "mobile app",
  entertainment_media: "streaming",

  nonprofit: "nonprofit",
  political_advocacy: "advocacy",
  employment_recruiting: "hiring",
  gambling_sweepstakes: "casino",
  dating: "dating app",
  crypto_web3: "crypto",
};

/**
 * The term to open the box with, from the brand's stored industry label.
 *
 * Resolved through getIndustryByLabel so a brand kit carrying an older label
 * ("Retail & E-commerce") still lands on a term. Null when the brand has no
 * industry yet, or one this map has never heard of — the box then opens empty
 * and waits, which is the honest answer: there is nothing to search on the
 * owner's behalf.
 */
export function defaultSearchTerm(industryLabel) {
  const id = getIndustryByLabel(industryLabel)?.id;
  return (id && SEARCH_TERMS[id]) || null;
}
