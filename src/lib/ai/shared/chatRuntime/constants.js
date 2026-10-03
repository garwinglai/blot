/**
 * What the status line says while a tool runs. Names the decision the owner is waiting
 * on, not the fetch behind it, and every tool needs an entry or its stretch is silent.
 */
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
  consult_budget_assessment: "Working out what a sale can cost you...",
  consult_campaign_summary: "Pulling campaign overview...",
  consult_brand_context: "Loading your brand kit...",

  propose_angle_options: "Checking the angles...",
  record_angle_choice: "Noting your angles...",
  propose_concepts: "Checking the hooks hold up...",
  record_concept_choice: "Noting your picks...",
  propose_strategy: "Checking the strategy's numbers...",
  build_campaign: "Building your campaign...",
  generate_remaining_creatives: "Finishing the ads that are still empty...",
  add_ad: "Adding the ad...",
  map_pixel_events: "Checking what your pixel records...",
  research_competitor_ads: "Reading what competitors are running...",
  inspect_website: "Opening your page...",
  open_page_analysis: "Getting your page analysis ready...",
  critique_creative: "Looking at your ad properly...",
  get_industry_benchmarks: "Checking what your category normally pays...",
  search_interests: "Finding those interests on Meta...",
  create_lead_form: "Setting up your instant form...",
  save_product_details: "Saving your numbers...",
  request_business_address: "Working out where these ads should run...",
  reevaluate_plan: "Rechecking the strategy against your edit...",
  fill_campaign_draft: "Filling that in...",
  edit_image: "Editing your image...",
  remove_background: "Removing the background...",
  propose_ad_ideas: "Thinking up ad ideas...",
  build_ad_from_idea: "Starting the ad...",
  generate_ad: "Designing your ad...",
  compose_images: "Combining your images...",
  upscale_image: "Upscaling your image...",
};

/** The status line when a tool runs again in the same turn, so the checklist doesn't show one row twice. */
export const TOOL_REPEAT_STEPS = {
  propose_strategy: "Rechecking the strategy's numbers...",
};

/**
 * What the status line says once a tool has answered, while Blot reads the result. A tool
 * without an entry hands the line back to the turn's resting status.
 */
export const TOOL_RESULT_STEPS = {
  propose_angle_options: (r) => (r?.recorded === false ? "Reworking what the check caught..." : "Writing up the angles..."),
  propose_concepts: (r) => (r?.recorded === false ? "Reworking what the check caught..." : "Writing up the concepts..."),
  propose_strategy: (r) => (r?.recorded === false ? "Fixing what the numbers check caught..."
    : r?.version > 1 ? "Writing up what changed..." : "Writing up your strategy..."),
  build_campaign: (r) => (r?.error ? "Working out what the build needs..." : "Writing up what you're getting..."),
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
