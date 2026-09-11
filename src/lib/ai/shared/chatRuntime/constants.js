/**
 * What the status line says while a tool runs.
 *
 * ⚠️ NAME THE DECISION, NOT THE FETCH. "Running budget analysis" describes our plumbing;
 * "Working out what a sale can cost you" describes the thing the owner is waiting to
 * learn. They are staring at this while deciding whether Blot can think, and a label
 * that names an internal process reads as software doing chores.
 *
 * ⚠️ AND EVERY STRATEGY TOOL NEEDS AN ENTRY. The campaign path's own tools —
 * diagnose_campaign, the scene pair, the build — had none at all, so the longest and
 * most opaque stretches of a campaign build fell through to the random phrase pool.
 * Measured 2026-09-11: the median turn is 42s and the worst was 488s, which is roughly
 * 160 random phrases in a row. A tool with no entry here is a stretch of silence.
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

  // ── the campaign path: every one of these was silent ──────────────────────
  // diagnose_campaign narrates its OWN phases as it runs (see its execute) because it
  // is the longest tool in the product; this is only what shows before the first phase
  // lands.
  // The goal beat's grounding read. Names the QUESTION it is answering rather than the
  // tables it is reading — the owner is waiting to hear what this campaign should be for.
  consult_business_model: "Reading how your business converts...",
  set_campaign_goal: "Noting what this campaign is for...",
  diagnose_campaign: "Reading your page and your numbers...",
  confirm_campaign_diagnosis: "Noting what you decided...",
  propose_ad_scenes: "Deciding what each ad should show...",
  confirm_ad_scenes: "Locking the shots in...",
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
