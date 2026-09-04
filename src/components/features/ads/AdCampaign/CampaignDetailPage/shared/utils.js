import { resultForRow } from "@/lib/ads/metrics/adResults";
import { formatMoney } from "@/lib/utils/money";

/**
 * Utility functions for campaign detail formatting
 */

/**
 * Meta money for the campaign tables.
 *
 * ⚠️ CURRENCY IS NOT OPTIONAL IN MEANING, only in argument. Meta bills each ad
 * account in its own currency and reports every figure in it, so a German
 * account's spend is euros. This used to hardcode "$" and rendered €3,400 as
 * "$3,400.00". Callers inside the campaign tree should use `useMoney()` from
 * CurrencyContext, which binds the active account; the bare default here keeps
 * the handful of currency-less callers reading exactly as they did.
 */
export function formatCurrency(cents, currency = "USD") {
  return formatMoney(cents, currency, { precision: "exact" });
}

// Ad set budget for a glance: per-day, lifetime total, or "Campaign" when the
// budget lives at the campaign level (CBO). Shared by the table and card so both
// read the same way.
export function formatAdSetBudget(adset, currency = "USD") {
  if (adset.dailyBudget) return `${formatCurrency(adset.dailyBudget, currency)}/day`;
  if (adset.lifetimeBudget) return `${formatCurrency(adset.lifetimeBudget, currency)} total`;
  return "Campaign";
}

export function formatNumber(num) {
  if (!num) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toLocaleString();
}

export function formatDate(dateString) {
  if (!dateString) return "—";
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * The link CTR to SHOW, straight from Meta. Null when it is genuinely unknown.
 *
 * ⚠️ NEVER FALL BACK TO `ctr`. Meta publishes two rates and they measure
 * different things: `ctr` counts every click — reactions, comments, expands,
 * profile taps — while `inline_link_click_ctr` counts clicks through to the
 * site. A live ad with 40 impressions, ONE reaction and ZERO link clicks came
 * back as `ctr: 2.5, inline_link_clicks: 0` and the old fallback rendered
 * "2.50%" for an ad nobody had clicked. The two are not substitutes.
 *
 * Meta OMITS the link rate entirely at zero, so absence is not the same as
 * missing: if the ad was served and no one clicked through, 0% is the
 * measurement and the number worth showing. Only a row where we cannot tell
 * (no impressions, or no link-click field at all) returns null.
 */
export function displayCtr(insights) {
  if (!insights) return null;
  if (insights.linkCtr != null) return Number(insights.linkCtr);
  const impressions = Number(insights.impressions ?? 0);
  const linkClicks = insights.linkClicks ?? insights.inlineLinkClicks ?? null;
  if (impressions > 0 && Number(linkClicks) === 0) return 0;
  return null;
}

/** Formatted for display: "2.93%", "0.00%", or "—" when truly unknown. */
export function formatCtr(insights) {
  const v = displayCtr(insights);
  return v == null ? "—" : `${v.toFixed(2)}%`;
}

/**
 * Results count for one breakdown row (region, age, day…).
 *
 * ⚠️ THIS SUMMED SUBSTRING MATCHES. `landing_page_view` also matched
 * `omni_landing_page_view` — Meta's alias for the very same views — so every
 * row counted them twice and added the clicks on top. Pass the campaign's
 * objective so a breakdown row counts the same thing the campaign header does.
 */
export function extractResultsFromInsightRow(row, objective) {
  return resultForRow(row?.actions, objective).count;
}
