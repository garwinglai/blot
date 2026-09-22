/**
 * Recording what strangers cost us — the COGS of work done before anyone has an
 * account. Writes to `public_spend`; nobody is ever charged from here.
 *
 * ⚠️ THIS EXISTS BECAUSE "UNMETERED BY DESIGN" QUIETLY MEANT "UNMEASURED".
 * meterCoverage.test.js has an UNMETERED_BY_DESIGN list — the /start brand crawl,
 * the landing audit, competitor research, the three free tools — every entry
 * correctly noting that there is no account to bill. All true, and it left the
 * spend invisible: the entire credit_ledger holds 27 comp rows worth $0.26 while
 * these paths run a 7-page Firecrawl crawl plus several LLM calls for every
 * visitor. "Nobody pays" and "nobody counts" are different decisions and only the
 * first one was ever made.
 *
 * It matters now because of the trial. With no card at signup, the true cost of
 * acquiring one customer is this table PLUS that person's trial spend, and
 * without this half the first number reads as zero.
 *
 * Never throws. A missing cost row must never break a stranger's onboarding —
 * same contract as recordCompedCost, for the same reason.
 */

import { createAdminClient } from "@/services/database/admin";

/** Where the money went. Kept small and closed so the roll-up stays legible. */
export const PUBLIC_SPEND_SOURCES = {
  ONBOARDING: "onboarding", // /start, before the account exists
  FREE_TOOL: "free_tool", // the three analyzers at /tools
  // ⚠️ THE ONE SOURCE WITH AN ACCOUNT BEHIND IT. The activation analysis is run FOR a
  // signed-up trial user, but Blot pays: it is a demonstration nobody asked for, and
  // quietly spending a trial credit on it would mean answering "we used one on you"
  // when they ask where it went. Its own key so the cost is a visible line, not
  // hidden inside onboarding's.
  ACTIVATION: "activation",
};

/**
 * Record one provider call made for someone with no account.
 *
 * `model` carries the same values credit_ledger uses (a model-registry key, or a
 * provider slug like "firecrawl/scrape"), because billingProviderFor() parses it
 * to decide which invoice a row belongs to. Passing anything else files the spend
 * under "Unknown" on /admin/cogs.
 */
export async function recordPublicSpend({ source, action, model, costUsd, metadata = {} }) {
  if (!source || !(costUsd > 0)) return;
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("public_spend").insert({
      source,
      action: action || null,
      model: model || null,
      est_cost_usd: costUsd,
      metadata,
    });
    if (error) console.error("[publicSpend] insert failed:", error.message);
  } catch (e) {
    console.error("[publicSpend] threw:", e?.message);
  }
}
