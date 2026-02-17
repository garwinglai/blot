/**
 * Blot AI tools for the home chat.
 * - propose_* tools: proposals requiring user approval (campaign actions)
 * - analyze_ad_performance: pulls Meta insights
 *
 * NOTE: smart_image_gen has been unwired for rebuild. See .claude/IMAGE_GENERATION_UNWIRED.md
 *
 * Legacy image tools (generate_ad_image, generate_creative_test, etc.) are deprecated.
 */

import { tool } from "ai";
import { z } from "zod";
import { fillImageRequest } from "@/lib/ads/constraint/fillImageRequest";
import { describeImageForEdits } from "@/lib/ads/constraint/describeImageForEdits";

const TOOL_RESULT_MESSAGE =
  "Proposal recorded. Tell the user to review and approve in the chat.";

// ── Proposal tools (static — don't depend on runtime config) ─────────

const proposalTools = {
  propose_create_campaign: tool({
    description:
      "Propose creating a new campaign in Meta (as a draft). Only call when you have: ad account id (or use the connected account), campaign name, and objective. If the user did not specify budget or other optional fields, you may omit them or ask in your reply. Include a short reason for the approval card.",
    inputSchema: z.object({
      adAccountId: z.string().optional().describe("Meta ad account ID (e.g. act_123). Omit to use the user's connected account."),
      name: z.string().describe("Campaign name"),
      objective: z.string().describe("Meta objective, e.g. OUTCOME_LEADS, OUTCOME_TRAFFIC, OUTCOME_ENGAGEMENT, OUTCOME_AWARENESS, OUTCOME_SALES"),
      dailyBudget: z.number().optional().describe("Daily budget in cents"),
      lifetimeBudget: z.number().optional().describe("Lifetime budget in cents"),
      reason: z.string().describe("Short reason for the approval card (e.g. 'Create Q2 lead gen campaign as requested')"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_duplicate_campaign: tool({
    description:
      "Propose duplicating an existing campaign (copy as draft). Only call when you have the source campaign id (from context or user). Include a short reason for the approval card.",
    inputSchema: z.object({
      sourceCampaignId: z.string().describe("Meta campaign ID to copy"),
      deepCopy: z.boolean().optional().describe("Copy ad sets and ads too. Only use for campaigns with 3 or fewer ads; omit for larger campaigns."),
      renamePrefix: z.string().optional(),
      renameSuffix: z.string().optional(),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_update_campaign: tool({
    description:
      "Propose updating a campaign (name, budget, or status to PAUSED/ARCHIVED). Do NOT use this to set status to ACTIVE; use propose_push_campaign for going live. Only call when you have the campaign id and the updates. Include a short reason.",
    inputSchema: z.object({
      campaignId: z.string().describe("Meta campaign ID to update"),
      updates: z.object({
        name: z.string().optional(),
        status: z.enum(["PAUSED", "ARCHIVED"]).optional().describe("Use PAUSED or ARCHIVED only; for going live use propose_push_campaign"),
        dailyBudget: z.number().optional().describe("Daily budget in cents"),
        lifetimeBudget: z.number().optional().describe("Lifetime budget in cents"),
      }),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),

  propose_push_campaign: tool({
    description:
      "Propose turning a draft campaign live (set status to ACTIVE). Only call when the user has confirmed they want to go live. Include a short reason.",
    inputSchema: z.object({
      campaignId: z.string().describe("Meta campaign ID to turn on"),
      reason: z.string().describe("Short reason for the approval card"),
    }),
    execute: async () => TOOL_RESULT_MESSAGE,
  }),
};

// ── Factory: builds tools with runtime context ───────────────────────

/**
 * Build the full tools object for the home chat.
 * @param {string|null} userAspectRatio - User-selected aspect ratio ("square", "portrait_4x5", "story", "landscape", or null)
 * @param {string|null} userLayoutId - User-selected layout template id (e.g. sq_topText_bottomImage) or null
 * @param {Object|null} brandKit - Structured brand data
 * @param {Object|null} supabase - Supabase client for DB/storage operations
 * @param {string|null} userId - Authenticated user ID
 * @param {Function|null} emitSSE - Callback to push SSE events mid-tool-execution (for pipeline step progress)
 * @param {string|null} conversationId - For fetching base ImageRequest when is_edit=true
 * @param {string[]} requestImageUrls - User-attached image URLs from this message (for vision analysis)
 * @returns {Object} Tools object for Vercel AI SDK
 */
export function buildBlotTools(userAspectRatio = null, userLayoutId = null, brandKit = null, supabase = null, userId = null, emitSSE = null, conversationId = null, requestImageUrls = []) {
  return {
    ...proposalTools,

    // ── Image request proposal (HITL) ─────────────────────────────────

    propose_image_request: tool({
      description:
        "Propose an image request for user approval. Call when the user asks to create or edit ad images, product shots, lifestyle photos, or any visual creative. " +
        "Set is_edit=true when revising the current proposal (change layout, copy, wireframe). Set is_edit=false when the user wants a NEW ad or different approach. " +
        "The user will see an approval card. Include a short reason. Do NOT use for non-image requests (copy, strategy, campaigns).",
      inputSchema: z.object({
        user_request: z.string().describe("User's request (e.g. 'create a lifestyle ad', 'change the layout to bottom text top image')"),
        is_edit: z.boolean().optional().describe("True when revising the current proposal or rejected draft. False when creating a new/different ad."),
        image_urls: z.array(z.string()).optional().describe("URLs of attached/referenced images for edits"),
        reason: z.string().describe("Short reason for the approval card"),
      }),
      execute: async ({ user_request, is_edit = false, image_urls, reason }) => {
        let baseImageRequest = null;
        if (is_edit && supabase && userId && conversationId) {
          const { data: conv } = await supabase
            .from("conversations")
            .select("metadata")
            .eq("id", conversationId)
            .eq("user_id", userId)
            .single();
          const meta = conv?.metadata || {};
          baseImageRequest =
            meta.pending_image_request?.image_request ?? meta.last_proposed_image_request ?? null;
        }

        // Prefer AI-provided image_urls; fall back to request-level attached images
        const urls = (image_urls?.length ? image_urls : requestImageUrls) || [];
        const imageDescription =
          urls.length > 0 ? await describeImageForEdits(urls) : null;

        const image_request = await fillImageRequest({
          user_request,
          image_urls: urls,
          userAspectRatio,
          userLayoutId,
          brandKit,
          baseImageRequest,
          imageDescription: imageDescription || undefined,
        });
        return JSON.stringify({
          message: "Proposal recorded. Tell the user to review and approve in the chat.",
          image_request,
          reason: reason || "User approved image request.",
        });
      },
    }),

    // ── Performance analysis tool ────────────────────────────────────

    analyze_ad_performance: tool({
      description:
        "Analyze performance of active Meta ad campaigns. Pulls metrics (impressions, clicks, CTR, CPC, conversions, ROAS) and identifies winners/losers. " +
        "IMPORTANT: Enforces minimum data thresholds before making recommendations — needs 500+ impressions and 48+ hours of data per ad. " +
        "Call when the user asks 'how are my ads doing?', 'any winners?', or 'should I pause anything?'. " +
        "Always end with a specific next-action recommendation.",
      inputSchema: z.object({
        campaign_id: z.string().optional().describe("Specific Meta campaign ID to analyze. Omit to analyze all active campaigns."),
        date_range: z.enum(["last_7d", "last_14d", "last_30d"]).default("last_7d").describe("Date range for analysis"),
      }),
      execute: async ({ campaign_id, date_range }) => {
        if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

        try {
          // Get user's Meta integration
          const { getMetaIntegration } = await import("@/lib/utils/getMetaIntegration");
          const integration = await getMetaIntegration(supabase, userId);

          if (!integration) {
            return JSON.stringify({ error: "No Meta account connected. Please connect your Meta ad account first." });
          }

          // Fetch insights
          const { getAccountInsights, getCampaignInsightsByAd } = await import("@/services/meta");
          const accessToken = integration.access_token;
          const adAccountId = integration.ad_account_id;

          if (!adAccountId) {
            return JSON.stringify({ error: "No ad account selected. Please select an ad account in settings." });
          }

          const datePresetMap = {
            last_7d: "last_7d",
            last_14d: "last_14d",
            last_30d: "last_30d",
          };

          let insights;
          if (campaign_id) {
            insights = await getCampaignInsightsByAd(accessToken, campaign_id, {
              datePreset: datePresetMap[date_range],
            });
          } else {
            insights = await getAccountInsights(accessToken, adAccountId, {
              datePreset: datePresetMap[date_range],
              level: "ad",
            });
          }

          if (!insights || insights.length === 0) {
            return JSON.stringify({
              type: "performance_report",
              status: "no_data",
              message: "No performance data found for the selected period. Make sure your campaigns are active and have been running for at least 24 hours.",
            });
          }

          const MIN_IMPRESSIONS = 500;
          const MIN_CLICKS = 20;
          const MIN_HOURS = 48;

          const adsWithEnoughData = insights.filter((ad) => {
            const impressions = parseInt(ad.impressions || "0");
            return impressions >= MIN_IMPRESSIONS;
          });

          const hasEnoughData = adsWithEnoughData.length >= 2;

          return JSON.stringify({
            type: "performance_report",
            date_range,
            campaign_id: campaign_id || "all",
            total_ads: insights.length,
            ads_with_sufficient_data: adsWithEnoughData.length,
            has_enough_data_for_recommendations: hasEnoughData,
            insights: insights.slice(0, 20),
            thresholds: {
              min_impressions: MIN_IMPRESSIONS,
              min_clicks: MIN_CLICKS,
              min_hours: MIN_HOURS,
              note: hasEnoughData
                ? "Sufficient data for recommendations"
                : `Need ${MIN_IMPRESSIONS}+ impressions per ad and ${MIN_HOURS}+ hours of runtime before declaring winners. ${adsWithEnoughData.length} of ${insights.length} ads meet the threshold.`,
            },
          });
        } catch (err) {
          console.error("[analyze_ad_performance] Error:", err.message);
          return JSON.stringify({ error: err.message || "Performance analysis failed" });
        }
      },
    }),
  };
}

/** Backward-compat: default tools with auto settings */
export const blotCampaignTools = buildBlotTools(null);

/**
 * Build pending_action from a Vercel AI SDK tool call.
 * @param {Object} toolCall - { toolName, args }
 * @returns {{ action: string, payload: Object, reason: string } | null}
 */
export function buildPendingActionFromToolCall(toolCall) {
  if (!toolCall) return null;

  const name = toolCall.toolName;
  const args = toolCall.input || toolCall.args || {};

  const actionMap = {
    propose_create_campaign: "create_campaign",
    propose_duplicate_campaign: "duplicate_campaign",
    propose_update_campaign: "update_campaign",
    propose_push_campaign: "push_campaign",
  };
  const action = actionMap[name];
  if (!action) return null;

  const reason = args.reason || "User approved.";
  let payload = {};

  if (action === "create_campaign") {
    payload = {
      adAccountId: args.adAccountId,
      name: args.name,
      objective: args.objective,
      dailyBudget: args.dailyBudget,
      lifetimeBudget: args.lifetimeBudget,
    };
  } else if (action === "duplicate_campaign") {
    payload = {
      sourceCampaignId: args.sourceCampaignId,
      deepCopy: args.deepCopy === true ? true : undefined,
      renamePrefix: args.renamePrefix,
      renameSuffix: args.renameSuffix,
    };
  } else if (action === "update_campaign") {
    payload = { campaignId: args.campaignId, updates: args.updates ?? {} };
  } else if (action === "push_campaign") {
    payload = { campaignId: args.campaignId };
  }

  return { action, payload, reason };
}

// ─────────────────────────────────────────────────────────────────────
// DEPRECATED TOOLS — kept for reference. These are disconnected from
// the chat and no longer served by buildBlotTools().
// ─────────────────────────────────────────────────────────────────────
//
// generate_ad_image — old single-model image gen (used imageModel param)
// generate_creative_test — batch angle-testing pipeline (v1)
// generate_winner_variations — round 2 of v1 creative testing
// generate_clean_ad — v2 template-first pipeline
// edit_ad_text — re-render text overlays on existing ads
// edit_ad_image — fal img2img editing
//
// If you need to restore any of these, check git history or the
// commented block below.
// ─────────────────────────────────────────────────────────────────────
