/**
 * Build the [PAGE CONTEXT — PLAN OPEN] block injected into the system prompt
 * when the client signals that the user has a campaign plan open in the side
 * panel. Pure formatter — no I/O, no LLM. Lives next to route.js because it
 * formats page-context injection used only by the route itself.
 */

import { getPlanProductName } from "@/lib/ads/plan/planAccessors";

export function buildPlanContextBlock(ctx) {
  const pd = ctx.plan_data || {};
  const bk = ctx.brand_kit_summary || {};
  const planId = ctx.planId && /^[\w-]+$/.test(ctx.planId) ? ctx.planId : null;
  const dollars = (cents) => (cents == null ? null : `$${Math.round(cents / 100)}`);
  // Strip newlines, control chars, and bracket sequences from user-controlled
  // fields before interpolating them into the system prompt. Prevents prompt
  // injection via fields like campaign_name and audience.description that may
  // echo intake answers from the user.
  const sanitize = (val) => {
    if (val == null) return val;
    return String(val)
      .replace(/[\r\n\t]+/g, " ")
      .replace(/\[(SYSTEM|USER|ASSISTANT|TOOL)/gi, "(​$1")
      .replace(/[\x00-\x1F\x7F]/g, "")
      .slice(0, 800)
      .trim();
  };
  const budgetLine = pd.budget_display || dollars(pd.budget_cents) || "unset";
  const durationDays = pd.schedule?.duration_days || null;
  const targetRoas = pd.success_metrics?.target_roas;
  const targetCpa = pd.success_metrics?.target_cpa_cents;
  const audience = sanitize(pd.audience?.description || pd.audience?.type) || "unset";
  const decisionWhys = pd.decision_whys || {};
  const learning = pd.learning_phase || {};
  const viability = pd.viability || {};
  const predictions = pd.predictions || null;
  const metricsSource = pd.metrics_source || null;
  const metricsPastWeight = pd.metrics_past_weight;
  const sourceLabel =
    metricsSource === "past_campaigns"
      ? `your past Meta campaign data (${Math.round((metricsPastWeight || 1) * 100)}% your data)`
      : metricsSource === "blend"
        ? `a blend of your past Meta data (${Math.round((metricsPastWeight || 0) * 100)}%) and industry averages`
        : metricsSource === "industry_benchmark"
          ? "industry averages for the user's category"
          : null;

  const lines = [
    "",
    "",
    "[PAGE CONTEXT — PLAN OPEN]",
    `The user has a campaign plan open in the side panel${planId ? ` (plan_id: ${planId})` : ""}. Use the values and reasoning below to ground every answer.`,
    "",
    "PLAN VALUES:",
    `- Campaign: ${sanitize(pd.campaign_name) || "Untitled"}`,
    `- Objective: ${sanitize(pd.objective) || "unset"}`,
    `- Budget: ${budgetLine} (${pd.budget_period || "daily"})${durationDays ? ` over ${durationDays} days` : ""}`,
    `- Audience: ${audience}`,
    pd.aov_cents ? `- Product price (AOV): ${dollars(pd.aov_cents)}` : null,
    targetRoas ? `- Target ROAS: ${targetRoas}x` : null,
    targetCpa ? `- Target CPA: ${dollars(targetCpa)}` : null,
    getPlanProductName(pd) ? `- Product focus: ${sanitize(getPlanProductName(pd))}` : null,
    "",
    "WHY THIS PLAN LOOKS THIS WAY (from rationale ledger):",
    decisionWhys.objective ? `- Objective: ${sanitize(decisionWhys.objective)}` : null,
    decisionWhys.targeting ? `- Targeting: ${sanitize(decisionWhys.targeting)}` : null,
    decisionWhys.budget_split ? `- Budget split: ${sanitize(decisionWhys.budget_split)}` : null,
    decisionWhys.creative_mix ? `- Creative mix: ${sanitize(decisionWhys.creative_mix)}` : null,
    decisionWhys.refresh_cadence
      ? `- Refresh cadence: ${sanitize(decisionWhys.refresh_cadence)}`
      : null,
    learning.explanation ? `- Learning phase: ${sanitize(learning.explanation)}` : null,
    viability.warning ? `- Viability warning: ${sanitize(viability.warning)}` : null,
    "",
    predictions ? "PROFITABILITY VERDICT (computed from CPM/CTR/CVR funnel math):" : null,
    predictions
      ? `- Verdict: ${predictions.verdict} (${predictions.gapPct >= 0 ? "+" : ""}${predictions.gapPct}% vs break-even)`
      : null,
    predictions
      ? `- Projected ROAS: ${predictions.projectedRoas}x  |  Break-even ROAS: ${predictions.breakEvenRoas}x`
      : null,
    predictions
      ? `- Projected funnel: ${predictions.projectedConversions} conversions, ${dollars(predictions.projectedRevenueCents)} revenue, ${dollars(predictions.projectedProfitCents)} net`
      : null,
    predictions && sourceLabel ? `- Math source: ${sourceLabel}` : null,
    predictions ? "" : null,
    "BRAND KIT CONTEXT:",
    bk.business_name ? `- Business: ${sanitize(bk.business_name)}` : null,
    bk.industry ? `- Industry: ${sanitize(bk.industry)}` : null,
    (bk.profit_margin_percent ?? bk.margin_percent) != null
      ? `- Profit margin: ${bk.profit_margin_percent ?? bk.margin_percent}%`
      : null,
    "",
    "RULES WHEN A PLAN IS OPEN:",
    '1. ROUTING. When the user asks a question about this plan, answer using the rationale above and cite the specific reason — never invent. When the user asks to CHANGE anything about this plan (budget, duration, audience, objective, creative angles, targets, etc.), call propose_plan_edit. This is the ONLY tool you should call for plan changes. Never call propose_plan_document — that tool is for first-time plan creation only and will error here. Never call create_campaign or any other proposal tool — those tools push BRAND NEW campaigns LIVE to Meta and do not edit this draft plan. "Change the budget to X" means edit the plan, not create a new campaign.',
    '2. ADVISORY VOICE. Be direct, confident, and caring — like a senior media buyer who wants the user to succeed. Acknowledge what they asked for in one sentence. Honestly evaluate it using the rationale and viability data above. If a change is risky, say so plainly. If it is fine, say so plainly. End with a short prompt like "What do you want to do?" Plain language only. No em dashes. No semicolons. Write like a human, not an AI.',
    "3. CITE SOURCES. Every claim about whether a change is sound must reference a playbook, benchmark, or brand-kit fact. Never claim something you cannot cite. The propose_plan_edit tool returns a sources list — quote it.",
    "4. NEVER REFUSE. The user has final say on their own campaign. Surface honest concerns, then surface the approval card with their requested values. Only the deterministic guardrails (config/blotGuardrails) are hard stops.",
    '5. BUNDLING. If the user asks for multiple changes in one message ("change budget to $200 and audience to women 35+"), pass them as ONE propose_plan_edit call with all changes in the array. One card, one approval.',
    "6. RESURFACE LOGIC. If the conversation already has a previous propose_plan_edit call that the user did not act on, look at the user's most recent message and decide:",
    '   - Refining the same change ("ok but what about $600?") — call propose_plan_edit again with the new value, bundling everything still in flight.',
    "   - Asking a follow-up question about the change — answer it, then call propose_plan_edit again at the end with the original or refined proposal.",
    "   - Pivoted to a new topic entirely — drop the proposal, do not call propose_plan_edit.",
    '   - Said "yes do it" or "go ahead" — still call propose_plan_edit. The button click is the only valid HITL signal. Never apply silently just because the user said yes in chat.',
  ];
  return lines.filter((l) => l !== null).join("\n");
}
