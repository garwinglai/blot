/**
 * Fresh-chat nudge — decide whether to offer a new chat because the thread has sprawled across many
 * campaigns. Breadth, NOT raw length: a long single-campaign deep-dive is Blot working well and must
 * never be nudged. We nudge only when the thread has touched several DISTINCT campaigns AND run long,
 * because that thread is expensive (whole history re-sent each turn) and hard to navigate.
 *
 * The swap boundary already keeps a mixed thread CORRECT — this is purely an efficiency/clarity
 * offer, and it's safe because the analysis (read, plan, ledger) is persisted, so a fresh chat
 * inherits full grounding.
 *
 * Distinct campaigns are read from the `active_campaign_id` stamps already on prior assistant
 * messages — free, deterministic, no LLM call. Debounced by breadth (`shownAtBreadth`): fires once
 * at 3 campaigns, and again only if a NEW campaign later joins the thread — never every turn.
 */

// Source: product decision 2026-07-01 — nudge on breadth, not length | confidence: HIGH
const MIN_DISTINCT_CAMPAIGNS = 3;
const MIN_USER_TURNS = 12;

/**
 * @param {Object} args
 * @param {Array<{role:string, metadata?:Object}>} [args.history] — prior messages (not the current turn)
 * @param {string|null} [args.activeCampaignId] — the campaign in context this turn
 * @param {number} [args.shownAtBreadth] — distinct-campaign count when we last nudged (debounce)
 * @returns {{ distinctCampaigns:number, userTurns:number, shouldNudge:boolean }}
 */
export function evaluateFreshChatNudge({ history = [], activeCampaignId = null, shownAtBreadth = 0 } = {}) {
  // No campaign in context → nothing to focus a fresh chat on.
  if (!activeCampaignId) return { distinctCampaigns: 0, userTurns: 0, shouldNudge: false };

  const touched = new Set([activeCampaignId]);
  let userTurns = 1; // the current turn (not yet in history)
  for (const m of history) {
    if (m.role === "user") userTurns += 1;
    else if (m.role === "assistant" && m.metadata?.active_campaign_id) touched.add(m.metadata.active_campaign_id);
  }
  const distinctCampaigns = touched.size;

  const shouldNudge =
    distinctCampaigns >= MIN_DISTINCT_CAMPAIGNS &&
    userTurns >= MIN_USER_TURNS &&
    distinctCampaigns > (shownAtBreadth || 0);

  return { distinctCampaigns, userTurns, shouldNudge };
}

export const FRESH_CHAT_NUDGE_THRESHOLDS = { MIN_DISTINCT_CAMPAIGNS, MIN_USER_TURNS };
