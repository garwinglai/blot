/**
 * Campaign-context route handler — used by /api/chat/stream/route.js when
 * conversation.metadata.campaign_id is set. Builds the campaign analyst
 * system prompt grounded in live Meta data + health context, optionally
 * wrapped with notification context.
 */

import { fetchCampaignContext } from "@/services/meta";
import { buildCampaignContext } from "@/services/analysis/buildCampaignContext";
import { buildCampaignAnalystPrompt } from "./systemPrompt";

/**
 * @param {Object} args
 * @param {Object} args.supabase
 * @param {string} args.userId
 * @param {string} args.campaignId
 * @param {Object|null} args.notificationCtx
 * @param {(notifType: string) => string} args.buildNotificationToolDirective
 * @returns {Promise<{ systemPromptOverride: string }>}
 */
export async function buildCampaignAnalystRoute({ supabase, userId, campaignId, notificationCtx, buildNotificationToolDirective }) {
  const [{ summary }, healthContext] = await Promise.all([
    fetchCampaignContext(campaignId, {}),
    buildCampaignContext(supabase, userId, campaignId),
  ]);
  let systemPromptOverride = buildCampaignAnalystPrompt(summary || "") + (healthContext || "");
  if (notificationCtx) {
    const nc = typeof notificationCtx === "string" ? { title: notificationCtx } : notificationCtx;
    systemPromptOverride = `\n[NOTIFICATION CONTEXT]\nThe user opened this chat from a notification.\nType: ${nc.type || "unknown"}\nTitle: ${nc.title}\nDetails: ${nc.body || "None"}\nRespond with specific, actionable advice for this situation. Do not ask what they need help with.${buildNotificationToolDirective(nc.type)}\n\n` + systemPromptOverride;
  }
  return { systemPromptOverride };
}
