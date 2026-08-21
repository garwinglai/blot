/**
 * Probe: does Meta actually accept the expanded upper-funnel optimization goals?
 *
 * The lists in resolveOptimization grew from two options per objective to four,
 * taken from Meta's DOCUMENTED enum rather than from the live API. Docs have
 * cost a launch here before, so this asks the platform directly.
 *
 * WHAT IT TOUCHES, EXACTLY:
 *   - Creates one PAUSED campaign per objective, named "[BLOT PROBE] ...".
 *   - Validates ad sets against it with execution_options: ['validate_only'],
 *     so NO ad set is ever created.
 *   - Deletes the campaign in a finally block.
 * Nothing is ever ACTIVE, no creative is attached, and no ad ever exists, so
 * there is no path to spend. The campaigns are the only real writes and they are
 * removed. If the script dies mid-run, look for "[BLOT PROBE]" in Ads Manager.
 *
 * Run:  npx vite-node --config vitest.config.js scripts/probeUpperFunnelGoals.mjs
 *
 *       vite-node, NOT node: the script imports the real planning modules
 *       through the @/ alias, and node resolves neither the alias nor their
 *       ESM. The vitest config is passed because the standalone vite-node
 *       run trips over this project's PostCSS config.
 */

import { createClient } from "@supabase/supabase-js";
import { optimizationEventOptions, metaGoalForEvent } from "@/lib/ads/plan/resolveOptimization";

const V = "v25.0";
const BASE = `https://graph.facebook.com/${V}`;
const OBJECTIVES = ["OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"];

const TARGETING = { geo_locations: { countries: ["US"] }, age_min: 18, age_max: 65 };

async function meta(path, { method = "GET", body = null, token }) {
  const url = `${BASE}${path}`;
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify({ ...body, access_token: token }) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.error_user_msg || json?.error?.message || `HTTP ${res.status}`);
  return json;
}

// vite-node does not take --env-file, so load .env.local here. Only the two
// keys this script needs are pulled out; nothing is printed.
import { readFileSync } from "node:fs";
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z_0-9]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);
const { data: rows, error } = await supabase
  .from("user_integrations")
  .select("access_token, ad_account_id, metadata")
  .eq("platform", "meta")
  .eq("is_active", true);
if (error) throw error;
if (!rows?.length) throw new Error("No active Meta integration found.");

const { access_token: token, ad_account_id: adAccount } = rows[0];
console.log(`Ad account: ${adAccount}  (${rows.length} integration row(s), using the first)\n`);

const results = [];
for (const objective of OBJECTIVES) {
  let campaignId = null;
  try {
    const c = await meta(`/${adAccount}/campaigns`, {
      method: "POST", token,
      body: {
        name: `[BLOT PROBE] ${objective} — safe to delete`,
        objective, status: "PAUSED",
        special_ad_categories: JSON.stringify([]),
        // ABO (budget on the ad sets, none on the campaign) requires this
        // explicitly — same as write.js does. Without it Meta rejects the
        // campaign outright, which is what the first probe run hit.
        is_adset_budget_sharing_enabled: "false",
      },
    });
    campaignId = c.id;

    for (const event of optimizationEventOptions(objective)) {
      const goal = metaGoalForEvent(objective, event);
      try {
        await meta(`/${adAccount}/adsets`, {
          method: "POST", token,
          body: {
            name: `[BLOT PROBE] ${event}`,
            campaign_id: campaignId,
            optimization_goal: goal,
            billing_event: "IMPRESSIONS",
            // Mirrors adsets/write.js: ABO ad sets carry their own bid strategy,
            // and the account rejects a create without one.
            bid_strategy: "LOWEST_COST_WITHOUT_CAP",
            daily_budget: 500,
            targeting: TARGETING,
            status: "PAUSED",
            execution_options: ["validate_only"],   // nothing is created
          },
        });
        results.push({ objective, event, goal, ok: true, error: "" });
      } catch (e) {
        results.push({ objective, event, goal, ok: false, error: e.message });
      }
    }
  } catch (e) {
    for (const event of optimizationEventOptions(objective)) {
      results.push({ objective, event, goal: metaGoalForEvent(objective, event), ok: false, error: `campaign: ${e.message}` });
    }
  } finally {
    if (campaignId) {
      try {
        await meta(`/${campaignId}`, { method: "DELETE", token, body: {} });
        console.log(`cleaned up probe campaign ${campaignId}`);
      } catch (e) {
        console.error(`⚠️  COULD NOT DELETE ${campaignId} — remove it in Ads Manager: ${e.message}`);
      }
    }
  }
}

console.log("");
for (const r of results) {
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.objective.padEnd(20)} ${r.event.padEnd(20)} → ${String(r.goal).padEnd(20)} ${r.error}`);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} accepted by Meta.`);
process.exit(failed.length ? 1 : 0);
