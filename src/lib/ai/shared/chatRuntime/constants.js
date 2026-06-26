// Phase 4E: tool names whose results return { pending_action } for the
// unified CampaignActionApprovalCard. Keep this in sync with buildToolsForMode.
export const CAMPAIGN_ACTION_TOOLS = new Set([
  "pause_entity",
  "resume_entity",
  "scale_budget",
  "duplicate_campaign",
  "recommend_revert_scale",
  "archive_entity",
  "set_account_spend_cap",
]);

export const TOOL_THINKING_STEPS = {
  ask_audience_type: "Asking audience type...",
  ask_budget_confirm: "Confirming budget...",
  set_budget_clarification: "Confirming budget...",
  ask_product_images: "Asking for product images...",
  list_campaigns: "Loading your campaigns...",
  get_account_spend_status: "Checking your account spending limit...",
  analyze_ad_performance: "Pulling performance data...",
  propose_plan_document: "Building your campaign plan...",
  propose_plan_edit: "Evaluating your changes...",
  consult_product_catalog: "Loading your products...",
  consult_budget_assessment: "Running budget analysis...",
  consult_campaign_summary: "Pulling campaign overview...",
  consult_brand_context: "Loading your brand kit...",
  edit_image: "Editing your image...",
  remove_background: "Removing the background...",
  generate_ad: "Designing your ad...",
  compose_images: "Combining your images...",
  upscale_image: "Upscaling your image...",
};

// Modes/intents that benefit from extended thinking (advisory / "agency brain" mode)
export const THINKING_INTENTS = new Set([
  "converse",
  "strategic_advice",
  "performance_analysis",
  "budget_strategy",
  "competitive_market",
  "creative_direction",
  "education",
]);

// Build messages array from history + new user message.
// Filter out empty content (Anthropic rejects it).
export function toMessages(history, userMessage) {
  const msgs = history
    .filter((m) => m.content && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }));
  msgs.push({ role: "user", content: userMessage });
  return msgs;
}
