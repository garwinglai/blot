/**
 * `refresh_meta_data` tool — strategist's escape hatch for catching external
 * changes the user surfaces in chat.
 *
 * When to call (LLM): the user explicitly mentions an external change to
 * their Meta ads infrastructure that wouldn't normally be caught by the
 * idle-gap delta poll yet:
 *   - "I just paused my Black Friday campaign"
 *   - "I added a new ad set"
 *   - "look at my new creative"
 *   - "I changed the audience on the Hydrogen campaign"
 *
 * Do NOT call:
 *   - Speculatively (don't poll on every turn)
 *   - On generic questions ("what's my CPA")
 *   - When the user is just discussing their plans
 *
 * What it does (deterministically):
 *   1. Looks up the user's Meta access token + ad account
 *   2. Runs the same 3-level delta poll as the idle-gap mechanism
 *   3. If structural changes detected: invalidates relevance + past-meta-ad-sets
 *      caches so the NEXT context load pulls fresh past data
 *   4. Returns a status summary the LLM can articulate to the user
 *
 * The tool does NOT mutate working_draft. It does NOT trigger an immediate
 * refetch (that's loadStrategistContext's job on the next turn). It only
 * advances bookmarks + invalidates the relevant cache sections.
 */

import { z } from "zod";
import { tool } from "ai";
import { runDeltaPoll } from "@/lib/ai/agents/strategist/metaDeltaPoll";
import { persistCacheUpdates } from "@/lib/ai/agents/strategist/contextCache";

/**
 * Factory — accepts the strategist runtime ctx and returns a Vercel AI SDK
 * tool. Mirrors the pattern of createMathTools / createDrilldownTools.
 *
 * @param {{ supabase, userId, conversationId }} ctx
 */
export function createRefreshMetaDataTool(ctx) {
  return tool({
    description:
      "Force-refresh past Meta ads data when the user explicitly mentions an external change " +
      "(launched / paused / modified a campaign, ad set, or ad outside Blot). Do NOT call " +
      "speculatively — only when the user surfaces a concrete change. Returns a summary " +
      "of what changed since the last cache stamp.",
    inputSchema: z.object({
      user_mentioned_change: z.string().min(3).max(200)
        .describe("Quote the user's exact phrasing about what changed (e.g., 'I just paused my Black Friday campaign')."),
    }),
    execute: async ({ user_mentioned_change }) => {
      console.log("\n[cpa-debug:refresh_meta_data] LLM-TRIGGERED REFRESH");
      console.log("  user said:", user_mentioned_change);
      try {
        const { supabase, userId, conversationId } = ctx;
        if (!supabase || !userId || !conversationId) {
          return { ok: false, error: "missing_context", message: "I can't refresh Meta data without the strategist runtime context." };
        }

        // Look up Meta access token + ad account.
        const { data: integration, error: integErr } = await supabase
          .from("user_integrations")
          .select("access_token, ad_account_id")
          .eq("user_id", userId).eq("platform", "meta").eq("is_active", true)
          .not("ad_account_id", "is", null).maybeSingle();
        if (integErr) {
          return { ok: false, error: "db_error", message: "Couldn't look up your Meta connection right now." };
        }
        if (!integration?.access_token || !integration?.ad_account_id) {
          return {
            ok: false,
            error: "no_meta_connection",
            message: "You don't have an active Meta integration on this account, so there's nothing to refresh.",
          };
        }

        // Read existing cache for current bookmarks.
        const { data: convRow } = await supabase
          .from("conversations").select("metadata")
          .eq("id", conversationId).eq("user_id", userId).maybeSingle();
        const cache = convRow?.metadata?.strategist_cache || {};
        const bookmarks = cache.meta_bookmarks || null;

        const cacheUpdates = {};
        const result = await runDeltaPoll({
          cacheUpdates,
          bookmarks,
          accessToken: integration.access_token,
          adAccountId: integration.ad_account_id,
        });

        if (result.skipped) {
          return {
            ok: true,
            refreshed: false,
            reason: result.reason || "unknown",
            user_mentioned_change,
            message: result.reason === "no_meta_connection"
              ? "Your Meta integration isn't active — nothing to refresh."
              : "Couldn't reach Meta for the refresh check; we'll catch the change on the next turn.",
          };
        }

        // Persist any cache invalidations + bookmark advances.
        if (Object.keys(cacheUpdates).length > 0) {
          await persistCacheUpdates(supabase, conversationId, userId, cacheUpdates);
        }

        return {
          ok: true,
          refreshed: result.changed,
          user_mentioned_change,
          changes_summary: result.changed_counts || null,
          message: result.changed
            ? `Pulled fresh Meta data. Detected changes since last sync: ${result.changed_counts.campaigns} campaigns, ${result.changed_counts.adsets} ad sets, ${result.changed_counts.ads} ads. The next time I look at past performance, I'll use the latest.`
            : "Pulled fresh Meta data. Nothing structural has changed since the last sync.",
        };
      } catch (err) {
        console.warn("[refresh_meta_data] threw:", err.message);
        return {
          ok: false,
          error: "tool_error",
          message: `Couldn't refresh Meta data: ${err.message}`,
        };
      }
    },
  });
}
