/**
 * The market a business advertises INTO: which country, which currency, whether
 * its prices carry tax, and what language its ads should be written in.
 *
 * Blot was built US-first, so all four were implicit: dollars, English, no VAT,
 * country "US". None of that holds for a German advertiser billing Meta in EUR
 * and selling to German buyers at VAT-inclusive prices.
 *
 * ⚠️ TWO OF THESE FOUR ARE ASKED, NEVER ASSUMED. Currency and country are facts
 * we can read (Meta reports the first, the plan carries the second). Tax and
 * copy language are the owner's call: a German shop may price ex-VAT for B2B and
 * may want English ads for an international audience. Guessing either produces
 * confident, wrong output — a break-even that is 19% too generous, or a set of
 * ads in a language the owner cannot use. So `needsTaxAsk` / `needsLanguageAsk`
 * flag them for Blot to raise in conversation, and until the owner answers
 * NOTHING changes: the math stays untaxed and the copy stays English.
 *
 * Stored under `business_profiles.campaign_defaults.market` — a jsonb column
 * that already carries arbitrary keys (see lib/assets/brandFace.js), so this
 * needs no schema change.
 */

import { pickCurrentCountry } from "@/lib/ads/plan/planEditTransforms";
import { getAdCurrency } from "@/lib/utils/getMetaIntegration";

/**
 * Primary advertising language per country, for the countries the region picker
 * offers. Only a DEFAULT for the question — never applied without an answer.
 * Countries absent here are treated as English-speaking, which is the safe
 * direction: Blot stays quiet rather than asking about a language it guessed.
 */
const COUNTRY_LANGUAGE = {
  DE: { code: "de", name: "German" },
  FR: { code: "fr", name: "French" },
  ES: { code: "es", name: "Spanish" },
  IT: { code: "it", name: "Italian" },
  NL: { code: "nl", name: "Dutch" },
  MX: { code: "es", name: "Spanish" },
  BR: { code: "pt", name: "Portuguese" },
  JP: { code: "ja", name: "Japanese" },
};

/**
 * Ad-account timezone → country. The last resort for "where is this business",
 * and for a brand-new signup the ONLY one: Memio Care connected a Europe/Berlin
 * account with no saved country, no address and no plan, so without this Blot
 * would never work out it was German and would never ask about language.
 *
 * Meta reports the zone per ad account and we already store it. Only the
 * countries the region picker offers — an unmapped zone yields null, which
 * reads as "unknown" rather than a guess.
 */
const TIMEZONE_COUNTRY = {
  "Europe/Berlin": "DE", "Europe/Vienna": "DE", "Europe/Zurich": "DE",
  "Europe/Paris": "FR", "Europe/Madrid": "ES", "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL", "Europe/Dublin": "IE", "Europe/London": "GB",
  "Europe/Lisbon": "PT",
  "America/Mexico_City": "MX", "America/Sao_Paulo": "BR",
  "Asia/Tokyo": "JP", "Asia/Singapore": "SG",
  "Australia/Sydney": "AU", "Australia/Melbourne": "AU", "Pacific/Auckland": "NZ",
};

function countryFromTimezone(tz) {
  if (!tz) return null;
  if (TIMEZONE_COUNTRY[tz]) return TIMEZONE_COUNTRY[tz];
  // Every America/* zone we do not list is North American, and Meta's US
  // accounts dominate that space — but Canada shares it, so this only answers
  // for the continent-wide case where guessing wrong changes nothing we do
  // (neither US nor CA triggers a tax or language question).
  if (/^America\//.test(tz)) return null;
  return null;
}

/** Countries whose advertised prices customarily INCLUDE consumption tax. */
const TAX_INCLUSIVE_BY_CUSTOM = new Set([
  "DE", "FR", "ES", "IT", "NL", "IE", "GB", "AU", "NZ", "JP", "SG", "BR", "MX",
]);

/**
 * Resolve the market for a business.
 *
 * @param {object} args
 * @param {object|null} args.campaignDefaults - business_profiles.campaign_defaults
 * @param {object|null} args.integration - a user_integrations row (Meta)
 * @param {object|null} args.planData - the plan in scope, if any
 * @param {string|null} args.profileCountry - business_profiles.country
 * @returns {{ country: string|null, currency: string, tax: object|null,
 *             copyLanguage: object|null, suggestedLanguage: object|null,
 *             needsTaxAsk: boolean, needsLanguageAsk: boolean }}
 */
export function resolveMarket({
  campaignDefaults = null,
  integration = null,
  planData = null,
  profileCountry = null,
} = {}) {
  const defaults = campaignDefaults && typeof campaignDefaults === "object" ? campaignDefaults : {};
  const saved = defaults.market && typeof defaults.market === "object" ? defaults.market : {};

  const currency = saved.ad_currency || getAdCurrency(integration);

  // The plan being worked on wins — it is the market this campaign actually
  // buys. pickCurrentCountry defaults to "US", so only trust it when a plan was
  // genuinely passed; otherwise fall through rather than inheriting that default.
  const country =
    (planData ? pickCurrentCountry(planData) : null)
    || saved.country
    || geoIntentCountry(defaults.geo?.intent)
    || (profileCountry || null)
    // Last resort, and the only signal a brand-new signup has.
    || countryFromTimezone(integration?.metadata?.ad_account_timezone)
    || null;

  const tax = saved.tax && typeof saved.tax === "object" ? saved.tax : null;
  const copyLanguage = saved.copy_language && typeof saved.copy_language === "object" ? saved.copy_language : null;
  const suggestedLanguage = country ? COUNTRY_LANGUAGE[country] || null : null;

  return {
    country,
    currency,
    tax,
    copyLanguage,
    suggestedLanguage,
    // Ask about tax when the money is not dollars, or the market customarily
    // prices tax-inclusive. Either alone is enough to make `price × margin` wrong.
    needsTaxAsk:
      tax?.asked !== true
      && (currency !== "USD" || (country ? TAX_INCLUSIVE_BY_CUSTOM.has(country) : false)),
    // Ask about language only when we have a concrete alternative to propose.
    needsLanguageAsk: copyLanguage?.asked !== true && Boolean(suggestedLanguage),
  };
}

function geoIntentCountry(intent) {
  if (!intent || typeof intent !== "object") return null;
  return intent.country || (Array.isArray(intent.countries) ? intent.countries[0] : null) || null;
}

/**
 * The geo to show the strategist when the owner has not set one yet.
 *
 * ⚠️ REPLACES A HARDCODED `{ country: "US" }` IN THREE PLACES. That default did
 * not buy anything — the deterministic pass-through decides real targeting — but
 * it told the model the market was America, so its competitors, CPM
 * expectations and seasonality all reasoned about the wrong country for every
 * advertiser outside the States.
 *
 * Returns null when we genuinely do not know, which reads as "unset" rather than
 * asserting a country nobody chose.
 *
 * Pure: reads only the context snapshot, so the strategist input builder that
 * declares itself I/O-free stays that way.
 *
 * @param {object|null} contextSnapshot
 * @returns {{ country: string, states: string[] }|null}
 */
export function fallbackGeo(contextSnapshot) {
  const business = contextSnapshot?.business || {};
  const defaults = business.campaign_defaults && typeof business.campaign_defaults === "object"
    ? business.campaign_defaults : {};
  const country =
    defaults.market?.country
    || geoIntentCountry(defaults.geo?.intent)
    || business.address?.country
    || null;
  // The empty string shows up on rows where a country field was written but
  // never filled — not an answer.
  return country ? { country, states: [] } : null;
}

/**
 * The language ad copy should be WRITTEN in. Null means English (the default
 * every prompt already assumes), so callers can skip the directive entirely.
 */
export function copyLanguageFor(market) {
  const chosen = market?.copyLanguage;
  if (!chosen?.asked) return null;
  if (!chosen.code || chosen.code === "en") return null;
  return { code: chosen.code, name: chosen.name || chosen.code };
}

/**
 * Net-of-tax revenue. The advertised price in a tax-inclusive market includes
 * money that belongs to the state, not the business, so break-even computed off
 * the gross price is too generous by exactly the tax fraction.
 *
 * A no-op unless the owner CONFIRMED both that prices are inclusive and the
 * rate — see the header. Returns the input unchanged in every other case.
 *
 * @param {number|null} cents - Gross amount in minor units.
 * @param {object|null} tax - { asked, inclusive, rate_pct }
 * @returns {number|null}
 */
export function netOfTax(cents, tax) {
  if (cents == null || !Number.isFinite(Number(cents))) return cents;
  if (!tax?.asked || tax.inclusive !== true) return cents;
  const rate = Number(tax.rate_pct);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 100) return cents;
  return Math.round(Number(cents) / (1 + rate / 100));
}

/**
 * The inverse: a net amount put back into shelf-price terms.
 *
 * ⚠️ NEEDED WHENEVER A NET NUMBER IS SHOWN TO THE OWNER AS A PRICE. Internally
 * everything works in net revenue once VAT is confirmed, but the owner sets a
 * tax-INCLUSIVE price in their store. Telling a German seller to "raise price to
 * €35" against a €49 shelf price reads as a 29% price cut, which is the opposite
 * of the advice. Round-trips with netOfTax to within a cent.
 *
 * @param {number|null} cents - Net amount in minor units.
 * @param {object|null} tax - { asked, inclusive, rate_pct }
 * @returns {number|null}
 */
export function grossOfTax(cents, tax) {
  if (cents == null || !Number.isFinite(Number(cents))) return cents;
  if (!tax?.asked || tax.inclusive !== true) return cents;
  const rate = Number(tax.rate_pct);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 100) return cents;
  return Math.round(Number(cents) * (1 + rate / 100));
}
