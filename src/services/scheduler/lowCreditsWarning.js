/**
 * Warn the owner a few days BEFORE credits run out, while the agent is still watching.
 *
 * Running out pauses the daily agent (see stoppedWatchingEmail), and the owner's ads keep
 * spending. This gives them time to top up first. Runs after each daily agent read, the moment
 * the balance has just moved.
 *
 * Days left = spendable credits / what the account spent per day over the last week (chat,
 * ads, analyses, everything). No warning when the plan refills before the money runs out, and
 * one warning per top-up: a newer credit grant clears it, so the next low point warns again.
 */

import { getCredits } from "@/lib/billing/credits";
import { maybeSendAlert } from "@/services/email/campaignAlerts";

export const WARN_DAYS = 3;
const DAY_MS = 86400000;
const WINDOW_DAYS = 7;
const TYPE = "low_credits";

/** Average credits spent per day over the last week, counted from the first spend in it. */
export function dailyBurn(rows, now) {
  const spent = rows.filter((r) => r.delta < 0);
  if (!spent.length) return 0;
  const first = Math.min(...spent.map((r) => Date.parse(r.created_at)));
  const days = Math.min(WINDOW_DAYS, Math.max(1, (now - first) / DAY_MS));
  return spent.reduce((sum, r) => sum - r.delta, 0) / days;
}

/** Whole days of credits left, or null when nothing is being spent. */
export function daysLeft(spendable, burn) {
  return burn > 0 ? Math.floor(spendable / burn) : null;
}

async function lastTopUpAt(admin, userId) {
  const { data } = await admin.from("credit_ledger").select("created_at")
    .eq("user_id", userId).gt("delta", 0).order("created_at", { ascending: false }).limit(1);
  return data?.[0]?.created_at || null;
}

async function warnedSince(admin, userId, since) {
  let q = admin.from("notifications").select("id").eq("user_id", userId).eq("type", TYPE);
  if (since) q = q.gt("created_at", since);
  const { data } = await q.limit(1);
  return (data || []).length > 0;
}

/** @returns {Promise<{ warned: boolean, days?: number|null }>} */
export async function maybeWarnLowCredits(admin, userId, { now = Date.now() } = {}) {
  try {
    const credits = await getCredits(userId, admin);
    const spendable = credits.spendable ?? 0;
    if (spendable <= 0) return { warned: false };

    const { data: rows } = await admin.from("credit_ledger").select("delta, created_at")
      .eq("user_id", userId).lt("delta", 0)
      .gte("created_at", new Date(now - WINDOW_DAYS * DAY_MS).toISOString());
    const days = daysLeft(spendable, dailyBurn(rows || [], now));
    if (days === null || days > WARN_DAYS) return { warned: false, days };

    // The plan refills before the money runs out: nothing to warn about.
    const { data: row } = await admin.from("user_credits").select("period_end").eq("user_id", userId).maybeSingle();
    const refill = row?.period_end ? Date.parse(row.period_end) : null;
    const paid = ["active", "trialing"].includes(credits.subscription_status);
    if (paid && refill && refill <= now + days * DAY_MS) return { warned: false, days };

    if (await warnedSince(admin, userId, await lastTopUpAt(admin, userId))) return { warned: false, days };

    const when = days <= 0 ? "by tomorrow" : `in about ${days} day${days === 1 ? "" : "s"}`;
    const title = "You're running low on credits";
    const body = `At the pace you've been using them, your credits run out ${when}. When they do, Blot stops checking your campaigns and stops emailing you when something breaks, but your ads keep running on Meta. Add credits or move to a bigger plan to keep Blot watching.`;
    await admin.from("notifications").insert({ user_id: userId, type: TYPE, title, body, is_critical: false, metadata: { days_left: days } });
    await maybeSendAlert(admin, userId, "account_issues", { title, body, ctaPath: "/home?panel=settings&tab=billing", ctaLabel: "Add credits" });
    return { warned: true, days };
  } catch (err) {
    console.warn("[scheduler] low-credits warning failed:", err?.message);
    return { warned: false };
  }
}
