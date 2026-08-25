export const TOOL_THINKING_STEPS = {
  ask_audience_type: "Asking audience type...",
  ask_budget_confirm: "Confirming budget...",
  set_budget_clarification: "Confirming budget...",
  list_campaigns: "Loading your campaigns...",
  get_account_spend_status: "Checking your account spending limit...",
  edit_ad_set: "Preparing the ad set change...",
  propose_creative: "Putting the creative together...",
  analyze_ad_performance: "Pulling performance data...",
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

// THINKING_INTENTS lived here: a set of modes that "benefit from extended
// thinking". It was unreachable for its whole life — the gate that read it was
// `hasTools ? disabled : !THINKING_INTENTS.has(mode)`, and tools are composed on
// every turn. Thinking is now on for every chat turn and the depth dial is
// `effort`, decided in shared/chatThinking.js, so there is nothing left to gate.
// Build messages array from history + new user message.
// Filter out empty content (Anthropic rejects it).
//
// `groundingBlock` (optional) is authoritative CURRENT state (e.g. the live plan
// structure) injected RIGHT BEFORE the user's message — the most-recent context
// the model reads. Placement matters: the system prompt sits above the whole
// history, so a state block there loses to dense, repeated claims in recent chat
// ("2 ad sets" said five turns ago). Attached to the latest user turn, the truth
// is the last thing read, so it wins. Prepended to the user message (not a
// separate turn) to avoid consecutive-same-role merges.
export function toMessages(history, userMessage, groundingBlock = "") {
  const msgs = history
    .filter((m) => m.content && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content }));
  const finalUser = groundingBlock && groundingBlock.trim()
    ? `${groundingBlock}\n\n─────────────\n[The block above is the live, current state as of THIS moment — trust it over anything said earlier in this chat. Now answer the user's message:]\n\n${userMessage}`
    : userMessage;
  msgs.push({ role: "user", content: finalUser });
  return msgs;
}
