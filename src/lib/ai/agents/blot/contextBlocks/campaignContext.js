/**
 * [CAMPAIGN CONTEXT] context block.
 *
 * Wraps assembleCampaignContext output and stamps it with a header so the
 * unified agent knows campaign-action tools (pause/scale/etc.) are live
 * for this turn. The actual context string is produced upstream by
 * services/analysis/buildCampaignContext.js — keep the renderer thin.
 */

export function renderCampaignContextBlock(campaignContextSummary) {
  if (!campaignContextSummary || !campaignContextSummary.trim()) return "";
  return `\n\n[CAMPAIGN CONTEXT — actions are live this turn]\n${campaignContextSummary.trim()}`;
}

/**
 * [PAGE CONTEXT] — lighter block for non-campaign panels (products, assets, etc).
 * Just a one-liner; the model uses it to disambiguate "this product" / "that one".
 */
export function renderPageContextBlock(panel, extras = "") {
  if (!panel) return "";
  return `\n\n[PAGE CONTEXT]\nThe user has the ${panel} panel open.${extras ? ` ${extras}` : ""}`;
}

/**
 * [PAGE CONTEXT SWITCH] — when the user moves between views mid-conversation.
 * Helps the agent cross-reference both contexts when the user says "that one".
 */
export function renderPageSwitchBlock(prevLabel, nextLabel) {
  if (!prevLabel || !nextLabel) return "";
  return [
    "",
    "",
    "[PAGE CONTEXT SWITCH]",
    `Previously: ${prevLabel}`,
    `Now: ${nextLabel}`,
    'If the user references "that," "the other one," or something from before, they may mean the previous context. Cross-reference both when relevant.',
  ].join("\n");
}
