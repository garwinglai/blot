/**
 * Build campaign context for chat system prompt injection.
 * Read-only: queries stored cron results, formats as markdown.
 * Never crashes chat — returns empty string on any error.
 */

import { fetchCampaignHealthData } from "./fetchCampaignHealthData";

/**
 * Fetch and format campaign health/lifecycle data for AI context.
 * @param {object} supabase - Supabase client (user-scoped or admin)
 * @param {string} userId
 * @param {string} campaignId
 * @returns {Promise<string>} Markdown context block or empty string
 */
export async function buildCampaignContext(supabase, userId, campaignId) {
  try {
    const dataMap = await fetchCampaignHealthData(supabase, userId, [campaignId]);
    const { health, diagnoses, actions, evaluations } = dataMap[campaignId] || {};

    if (!health && !diagnoses?.length && !actions?.length) {
      return "\n[CAMPAIGN HEALTH] Data still collecting — scores appear after 48 hours of running.\n";
    }

    let context = "\n[CAMPAIGN HEALTH]\n";

    if (health) {
      context += `Overall: ${health.composite_health?.toUpperCase() || "UNKNOWN"}\n`;
      context += `Signals: break-even=${fmtSignal(health.break_even_signal)}, benchmark=${fmtSignal(health.benchmark_signal)}, trajectory=${fmtSignal(health.trajectory_signal)}, funnel=${fmtSignal(health.funnel_signal)}, segment=${fmtSignal(health.segment_signal)}, creative=${fmtSignal(health.creative_signal)}\n`;
    }

    if (diagnoses?.length > 0) {
      context += `\nActive issues (${diagnoses.length}):\n`;
      for (const d of diagnoses) {
        context += `- [${d.severity}] ${d.title}${d.prescription ? ` → ${d.prescription}` : ""}\n`;
      }
    }

    if (evaluations?.length > 0) {
      context += `\nTest evaluations:\n`;
      for (const e of evaluations) {
        const winnerNote = e.winner_entity_id ? ` Winner: ${e.winner_entity_id} (${e.winner_reason})` : "";
        context += `- ${e.level} level: ${e.status}.${winnerNote}\n`;
      }
    }

    if (actions?.length > 0) {
      context += `\nPending recommendations (${actions.length}):\n`;
      for (const a of actions) {
        context += `- [${a.severity}] ${a.action_type} on ${a.entity_type} ${a.entity_id}: ${a.reasoning}\n`;
      }
    }

    return context;
  } catch (err) {
    console.error("[buildCampaignContext] Failed:", err.message);
    return "";
  }
}

function fmtSignal(signal) {
  if (!signal) return "—";
  return signal.status || signal.severity || JSON.stringify(signal);
}
