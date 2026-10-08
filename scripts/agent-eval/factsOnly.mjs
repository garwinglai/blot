#!/usr/bin/env node
/**
 * Free smoke test for the replay: fetch + gatherFacts for a few replayed mornings, NO
 * model calls and no writes. Run it before spending on replay.mjs to check each morning
 * reads as the campaign stood that day (live, with that day's spend), not as it is now.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/factsOnly.mjs -- \
 *     --campaign <metaCampaignId> --start YYYY-MM-DD --days 3 [--plant tracking:YYYY-MM-DD]
 */

import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { installPlant } from "./plantedFetch.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();

const args = process.argv.slice(2);
const arg = (name, dflt = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const campaignId = arg("campaign");
const start = arg("start");
const days = Number(arg("days", "3"));
if (arg("plant")) { const [kind, from] = arg("plant").split(":"); installPlant({ kind, from }); }
const addDays = (iso, n) => new RealDate(new RealDate(`${iso}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { fetchFreshCampaignData } = await import("@/services/analysis/fetchFreshData");
const { gatherFacts } = await import("@/services/analysis/onDemand/gatherFacts");

const { data: owners } = await admin.from("campaign_metrics_daily").select("user_id").eq("campaign_id", campaignId).limit(1);
const { data: integ } = await admin.from("user_integrations").select("access_token").eq("user_id", owners?.[0]?.user_id)
  .eq("platform", "meta").eq("is_active", true).order("connected_at", { ascending: true }).limit(1);
const token = integ?.[0]?.access_token;

for (let i = 0; i < days; i++) {
  const asOf = addDays(start, i);
  setMorning(asOf);
  const fresh = await fetchFreshCampaignData(token, campaignId, { window: "last_14d", asOf });
  if (!fresh) { console.log(asOf, "FETCH FAILED"); continue; }
  const facts = gatherFacts(fresh, {});
  console.log(JSON.stringify({
    asOf,
    today_line: new Date().toISOString(),
    state: facts.campaign_state,
    status: facts.status,
    lifetime_spend: fresh.lifetime?.spend,
    lifetime_last_day: fresh.lifetime?.dateStop,
    last7_spend: fresh.last7Days?.spend,
    window_spend: facts.campaign?.spend_cents,
    results: facts.campaign?.results,
    ads: (fresh.adSummaries || []).length,
    active_ads: (fresh.adSummaries || []).filter((a) => a.effectiveStatus === "ACTIVE").length,
    daily_days: fresh.dailyRaw?.length,
    daily_tail: (fresh.dailyRaw || []).slice(-4).map((r) => `${r.dateStart} $${r.spend} clicks ${r.clicks} purch ${(r.actions || []).filter((a) => a.actionType === "purchase" || a.action_type === "purchase").map((a) => a.value).join(",") || 0}`),
    last_daily: fresh.dailyRaw?.at(-1)?.dateStart,
    account: facts.account || null,
    operational: (facts.operational || []).map((o) => `${o.severity}: ${o.key || o.title || o.issue}`),
  }));
}
process.exit(0);
