/**
 * Which critical problems one ad account's snapshot shows. Pure, no AI, no I/O.
 *
 * Only things an owner must hear about NOW: money spending wrong, or ads that stopped. Anything
 * that needs judgment (is this ad any good, should this budget move) stays with the daily agent.
 *
 * Each problem's `key` names the problem AND what it is about, so the same problem on two
 * campaigns is two alerts, and the same problem seen every hour is one.
 */

// Meta lets a day run up to 75% over the daily budget. Past that, something changed.
export const OVERSPEND_RATIO = 1.75;
// Too early in the day, a pace projection is noise.
const PACE_FROM_HOUR = 6;
// "Spent nothing today" only means something once half the day is gone.
const STOPPED_FROM_HOUR = 12;

const NOT_RUNNING = {
  DISAPPROVED: "Meta rejected the campaign",
  WITH_ISSUES: "it has an issue",
  PENDING_BILLING_INFO: "Meta needs your billing details",
};

export function detectProblems({ account, clock, campaigns }) {
  const money = (c) => new Intl.NumberFormat("en-US", { style: "currency", currency: account?.currency || "USD" }).format(c / 100);
  const out = [];
  const add = (key, scope, category, title, body, campaign = null) =>
    out.push({ key: `${key}:${scope}`, scope, category, title, body, campaignId: campaign?.id || null, campaignName: campaign?.name || null });

  // The whole account is stopped. Every campaign in it is dark, so this says it once.
  if (account && account.canDeliver === false) {
    if (account.isSpendLimitReached) {
      add("account_spend_cap", account.id, "account_issues", "Your ad account hit its spending limit",
        `Meta stopped every campaign in your ad account because it reached its spending limit${account.spendCap ? ` of ${money(account.spendCap)}` : ""}. Nothing runs until the limit is raised or removed in Meta.`);
    } else {
      add("account_blocked", account.id, "account_issues", "Your ad account can't run ads",
        `Meta reports your ad account as ${String(account.accountStatus || "blocked").replace(/_/g, " ")}. Every campaign is stopped until this is fixed in Meta, usually under Billing or Account Quality.`);
    }
    return out;
  }

  for (const c of campaigns || []) {
    const before = out.length;
    for (const ad of c.rejectedAds || []) {
      add("ad_rejected", ad.id, "ad_rejections", `Meta rejected an ad in ${c.name}`,
        `Meta rejected the ad "${ad.name}", so it won't run. Open the campaign in Blot to fix it or swap in a new ad.`, c);
    }
    for (const f of c.flagged || []) {
      const said = f.reason ? ` Meta says: ${String(f.reason).replace(/\.$/, "")}.` : "";
      add("flagged", f.id, "account_issues", `An ${f.level} in ${c.name} has a problem`,
        `Meta flagged the ${f.level} "${f.name}", so it may stop delivering.${said} Open the campaign in Blot to see what to fix.`, c);
    }
    const why = NOT_RUNNING[c.effectiveStatus] || (c.issues?.length ? "it has an issue" : null);
    if (why) {
      const said = c.issues?.length ? ` Meta says: ${c.issues.slice(0, 2).join(" ")}` : "";
      add("not_running", c.id, "account_issues", `${c.name} isn't running`,
        `${c.name} stopped because ${why}.${said} It won't spend or get results until this is fixed.`, c);
    }
    if (c.lifetimeBudget > 0 && c.budgetRemaining != null && c.budgetRemaining <= c.lifetimeBudget * 0.02) {
      add("budget_spent_out", c.id, "performance_alerts", `${c.name} has spent its whole budget`,
        `${c.name} used up its total budget of ${money(c.lifetimeBudget)}, so Meta stopped it. Add budget if you want it to keep running.`, c);
    }
    if (c.spendCap > 0 && c.lifetimeSpend >= c.spendCap * 0.98) {
      add("spend_cap_reached", c.id, "performance_alerts", `${c.name} hit its spending limit`,
        `${c.name} reached its spending limit of ${money(c.spendCap)}, so Meta stopped it even though it still shows as active. Raise or remove the limit to keep it running.`, c);
    }
    const dayShare = Math.max(clock.hour, 0.5) / 24;
    const pace = c.spendToday / dayShare;
    const over = c.dailyBudget > 0 && (c.spendToday > c.dailyBudget * OVERSPEND_RATIO
      || (clock.hour >= PACE_FROM_HOUR && c.spendToday >= c.dailyBudget && pace > c.dailyBudget * OVERSPEND_RATIO));
    if (over) {
      add("overspending", c.id, "performance_alerts", `${c.name} is spending faster than its budget`,
        `${c.name} has spent ${money(c.spendToday)} today on a daily budget of ${money(c.dailyBudget)}, on pace for about ${money(pace)} by the end of the day. Meta can go up to 75% over on a single day, but this is past that. Check whether the budget was changed.`, c);
    }
    // Nothing else explains it: Meta calls it active, it spent yesterday, nothing today.
    if (out.length === before && c.effectiveStatus === "ACTIVE" && clock.hour >= STOPPED_FROM_HOUR && c.spendToday === 0 && c.spendYesterday > 0) {
      add("stopped_spending", c.id, "performance_alerts", `${c.name} stopped spending`,
        `${c.name} has spent nothing today after spending ${money(c.spendYesterday)} yesterday. Meta still shows it as active, so something is holding it back. Check it in Ads Manager or ask Blot to look.`, c);
    }
  }
  return out;
}
