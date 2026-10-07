/**
 * What the hourly spend check needs from Meta for ONE ad account: the account's own status,
 * each live Blot campaign's state, and what it spent yesterday and so far today. No AI.
 *
 * Three calls per account (four if a campaign has a spending limit), whatever the number of
 * campaigns. Spend comes back from Meta in currency units and is converted to cents here so
 * every number in the snapshot compares directly with Meta's budgets.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { getAdAccountSpendingStatus } from "@/services/meta/campaigns/read";

const CAMPAIGN_FIELDS = [
  "id", "name", "effective_status", "daily_budget", "lifetime_budget", "budget_remaining",
  "spend_cap", "issues_info",
  "adsets.limit(100){id,name,daily_budget,effective_status,issues_info}",
  "ads.limit(200){id,name,effective_status,issues_info}",
].join(",");

const cents = (v) => Math.round((parseFloat(v) || 0) * 100);
const num = (v) => (v == null || v === "" ? 0 : Number(v) || 0);

/** The account's calendar date and hour (with minutes) at `now`, in its own timezone. */
export function localClock(timeZone, now) {
  const tz = timeZone || "UTC";
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now).map((p) => [p.type, p.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const y = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day) - 86400000);
  return { today, yesterday: y.toISOString().slice(0, 10), hour: +parts.hour + +parts.minute / 60 };
}

const reasonOf = (o) => (o.issues_info || []).map((i) => i.error_summary || i.error_message).find(Boolean) || null;

/** Ads and ad sets Meta marked WITH_ISSUES (a rejected ad is its own alert, not this one). */
export function flaggedChildren(c) {
  const sets = (c.adsets?.data || []).filter((s) => s.effective_status === "WITH_ISSUES")
    .map((s) => ({ id: s.id, name: s.name, level: "ad set", reason: reasonOf(s) }));
  const ads = (c.ads?.data || []).filter((a) => a.effective_status === "WITH_ISSUES")
    .map((a) => ({ id: a.id, name: a.name, level: "ad", reason: reasonOf(a) }));
  return [...sets, ...ads];
}

const idFilter = (field, ids) => JSON.stringify([{ field, operator: "IN", value: ids }]);

export async function fetchAccountSnapshot(accessToken, adAccountId, metaCampaignIds, now = new Date()) {
  const client = createMetaClient(accessToken);
  const act = String(adAccountId).startsWith("act_") ? adAccountId : `act_${adAccountId}`;
  const ids = metaCampaignIds.map(String);

  const [account, campaignsRes] = await Promise.all([
    getAdAccountSpendingStatus(accessToken, act),
    client.request(`/${act}/campaigns`, { params: { fields: CAMPAIGN_FIELDS, filtering: idFilter("id", ids), limit: 100 } }),
  ]);
  const raw = campaignsRes?.data || [];
  const clock = localClock(account.timezone, now);
  if (!raw.length) return { account, clock, campaigns: [] };

  const found = raw.map((c) => c.id);
  const insights = (params) => client.request(`/${act}/insights`, {
    params: { level: "campaign", fields: "campaign_id,spend", filtering: idFilter("campaign.id", found), limit: 500, ...params },
  });
  const capped = raw.filter((c) => num(c.spend_cap) > 0).map((c) => c.id);
  const [daily, lifetime] = await Promise.all([
    insights({ time_range: JSON.stringify({ since: clock.yesterday, until: clock.today }), time_increment: 1 }),
    capped.length ? insights({ date_preset: "maximum" }) : Promise.resolve({ data: [] }),
  ]);

  const spendOn = (id, day) => cents((daily?.data || []).find((r) => r.campaign_id === id && r.date_start === day)?.spend);
  const campaigns = raw.map((c) => {
    const liveSets = (c.adsets?.data || []).filter((s) => s.effective_status === "ACTIVE");
    return {
      id: c.id,
      name: c.name,
      effectiveStatus: c.effective_status,
      // Campaign budget, or the sum of its running ad sets' budgets when they hold it.
      dailyBudget: num(c.daily_budget) || liveSets.reduce((sum, s) => sum + num(s.daily_budget), 0),
      lifetimeBudget: num(c.lifetime_budget),
      budgetRemaining: c.budget_remaining == null ? null : num(c.budget_remaining),
      spendCap: num(c.spend_cap),
      lifetimeSpend: cents((lifetime?.data || []).find((r) => r.campaign_id === c.id)?.spend),
      issues: (c.issues_info || []).map((i) => i.error_summary || i.error_message).filter(Boolean),
      spendToday: spendOn(c.id, clock.today),
      spendYesterday: spendOn(c.id, clock.yesterday),
      // Every ad and ad set Meta answered for, so an alert on one that is fine now can clear.
      objectIds: [...(c.adsets?.data || []), ...(c.ads?.data || [])].map((o) => o.id),
      flagged: flaggedChildren(c),
      rejectedAds: (c.ads?.data || []).filter((a) => a.effective_status === "DISAPPROVED").map((a) => ({ id: a.id, name: a.name })),
    };
  });
  return { account, clock, campaigns };
}
