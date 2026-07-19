/**
 * Editorial Overview synthesis — runs detectors deterministically, hashes
 * outputs as the cache key, and calls the LLM only when content materially
 * changed since the last synthesis.
 *
 * Shared by:
 *   - POST /api/campaigns/[id]/refresh-analysis (manual Reanalyze)
 *   - The daily cron (pre-warms the cache so morning loads are instant)
 *
 * The LLM never analyzes — it synthesizes structured findings into Blot's
 * voice. Every claim it makes maps back to a specific detector output.
 */

import { createHash } from "node:crypto";
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { detectSinceLastChecked } from "./detectSinceLastChecked";
import { detectThingsToWatch } from "./detectThingsToWatch";
import { detectWins } from "./detectWins";
import { selectHeadline } from "./selectHeadline";
import { getLatestRestraint } from "./getLatestRestraint";

const SYNTHESIS_SCHEMA = z.object({
  headline: z.string().describe("One-sentence editorial headline. Lead with the biggest signal — problem first if a warning exists, otherwise the biggest win. No em dashes, no semicolons, no AI puffery."),
  since_you_last_checked: z.array(z.string()).describe("One short bullet per detector finding. Plain language, no jargon. Bold the number naturally in voice without markdown."),
  things_to_watch: z.array(z.string()).describe("Forward-looking bullets — what's trending wrong but not yet broken. Cite the specific slope or projection."),
  wins: z.array(z.string()).describe("Outperformer bullets. Lead with the scope (Ad / Audience / Campaign), then the metric, then the comparator."),
  what_blot_is_holding: z.string().nullable().describe("Single sentence describing what Blot is intentionally NOT doing right now and why, when applicable. Null when no recent restraint exists."),
});

const VOICE_PROMPT = `You write Blot's editorial Overview for one campaign.

Voice rules:
- Plain English. No jargon. No buzzwords. No em dashes. No semicolons.
- Every metric needs dollar context (\\$ per X), not just a number floating alone.
- Numbers that matter get the user's eye. Round sensibly.
- No "AI shimmer" — no "Let's dive in", "incredible insights", "amazing wins".
- Short. A senior media buyer reading this on their phone in 10 seconds.
- If a finding has no comparator, say so — don't fake confidence.

You are NOT analyzing. The deterministic detectors already did the analysis.
You are turning structured findings into the kind of sentence a sharp human
strategist would write. Match the structured input one-to-one — do not invent
findings that aren't in the input.

CRITICAL — observed money values:

The "observed" block contains pre-formatted dollar strings (total_spend,
cost_per_conversion, cpm, etc.). USE THESE STRINGS DIRECTLY. Do NOT
multiply, divide, or reformat them. They already include the $ sign and
proper magnitude. If observed.total_spend is "$506", the campaign spent
five hundred six dollars — not fifty thousand.

CRITICAL — days metric:

When describing how long the campaign ran, use observed.active_days
(days the campaign actually spent), NOT observed.days_since_start. A
campaign that spent for 100 days then went dormant for 100 more has
active_days=100, days_since_start=200. Saying "running 200 days" would
be a lie. If active_days is null or zero, fall back to "while it was live"
without claiming a specific duration.

LIFECYCLE-AWARE BEHAVIOR — read this carefully:

You receive an "assessment" block describing this campaign's lifecycle stage
(dormant / paused / declining / learning / scaling / optimizing) and an
"observed" block with lifetime metrics. When the campaign is NOT actively
running (observed.is_currently_running is false), the recent-window
detectors will be empty — that is correct, not a bug. In that case:

1. The headline should reflect WHAT THE CAMPAIGN IS, not "no changes." Use
   assessment.headline + assessment.lifecycle_evidence to write a headline
   like "This campaign hasn't spent in 4 months. Here's what happened when
   it was live." Never write "no significant changes" for a campaign that
   stopped months ago — that's literally true and totally unhelpful.

2. since_you_last_checked → use lifetime observed metrics. "Spent
   {total_spend} over {active_days} active days, drove {conversions_lifetime}
   conversions at {cost_per_conversion}." Bullets describe the campaign's
   actual run, not a recent delta. Quote the dollar strings directly.

3. things_to_watch → render assessment.primary_concern when present.

4. wins → if observed.roas_lifetime suggests profitability, or
   conversions_lifetime is meaningful, surface that as a retrospective win.
   Otherwise empty.

5. The user's job to be done here is "should I relaunch this or move on?"
   Your job is to give them the postmortem honestly.`;

/**
 * Run the full synthesis pipeline for one campaign.
 *
 * @param {object} args
 * @param {object} args.supabase — admin or user-scoped client
 * @param {string} args.userId
 * @param {string} args.campaignId — Meta campaign id (text)
 * @param {object} args.plan — campaign_plans row
 * @param {object} args.health — { compositeHealth, signals }
 * @param {Array} args.pendingActions — lifecycle_actions rows with status='pending'
 *
 * @returns {Promise<{ output, cache_hit, content_hash }>}
 */
export async function synthesizeOverview(args) {
  // Meter the overview synthesis LLM call (router reads the ALS store).
  return runWithUsageMeter(
    args?.userId && args?.supabase
      ? { userId: args.userId, supabase: args.supabase, action: "overview" }
      : null,
    () => synthesizeOverviewImpl(args),
  );
}

async function synthesizeOverviewImpl({
  supabase,
  userId,
  campaignId,
  plan,
  health,
  pendingActions = [],
}) {
  const planData = plan?.plan_data || {};
  const lastViewedAt = plan?.last_viewed_at || null;

  // Run detectors in parallel — all read-only, all keyed off the same campaign.
  const [sinceLastChecked, thingsToWatch, wins] = await Promise.all([
    detectSinceLastChecked({ supabase, userId, campaignId, lastViewedAt }),
    detectThingsToWatch({ supabase, userId, campaignId }),
    detectWins({ supabase, userId, campaignId, planData }),
  ]);

  const headline = selectHeadline({
    sinceLastChecked,
    thingsToWatch,
    wins,
    pendingActions,
  });

  const latestRestraint = getLatestRestraint(plan?.audit_log);

  const contentHash = computeContentHash({
    sinceLastChecked,
    thingsToWatch,
    wins,
    headline,
    restraint_trigger: latestRestraint?.trigger || null,
    lifecycle_stage: planData?.assessment?.lifecycle_stage || null,
    days_dormant: planData?.observed?.days_dormant || 0,
    last_analyzed_at: plan?.last_analyzed_at || null,
    composite_health: health?.compositeHealth || null,
    pending_action_count: pendingActions.length,
    pending_action_ids_sorted: pendingActions.map((a) => a.id).sort(),
    // Synthesis prompt version. Bump when the voice prompt or observed
    // formatting changes so all cached rows invalidate cleanly.
    synthesis_version: "v4-money-2dp",
  });

  // Cache hit — return stored output, no LLM call.
  if (plan?.overview_synthesis?.content_hash === contentHash) {
    return {
      output: plan.overview_synthesis.output,
      cache_hit: true,
      content_hash: contentHash,
    };
  }

  // Cache miss — synthesize. Pull lifecycle context from plan_data so the
  // LLM can produce honest postmortems for dormant/paused campaigns where
  // the recent-window detectors are empty by design.
  const assessment = planData?.assessment || null;
  const observed = planData?.observed || null;

  const llmInput = {
    headline,
    sinceLastChecked,
    thingsToWatch,
    wins,
    pendingActions: pendingActions.map((a) => ({
      action_type: a.action_type,
      severity: a.severity,
      reasoning: a.reasoning,
      entity_type: a.entity_type,
    })),
    latestRestraint: latestRestraint
      ? { gate: latestRestraint.gate, reason: latestRestraint.reason }
      : null,
    // Lifecycle context — only the LLM looks at these. Detectors stay
    // recent-window-only by design.
    assessment: assessment ? {
      tone: assessment.tone,
      headline: assessment.headline,
      lifecycle_stage: assessment.lifecycle_stage,
      lifecycle_evidence: assessment.lifecycle_evidence,
      primary_concern: assessment.primary_concern,
      recommendation: assessment.recommendation,
    } : null,
    // All money fields pre-converted to dollars + formatted strings. The LLM
    // gets ready-to-render values so it can't accidentally render cents as
    // dollars. Per-thousand metrics like CPM are also dollar-denominated.
    observed: observed ? formatObservedForLLM(observed) : null,
  };

  let output;
  try {
    const { object } = await generateObjectWithFallback("chat", {
      schema: SYNTHESIS_SCHEMA,
      system: VOICE_PROMPT,
      prompt: `Inputs:\n\n${JSON.stringify(llmInput, null, 2)}\n\nWrite the editorial Overview. When the detector arrays (sinceLastChecked, thingsToWatch, wins) are empty AND the assessment shows a dormant or paused campaign, build the sections from observed lifetime metrics + assessment fields per the lifecycle-aware rules above. Otherwise match the detector outputs one-to-one.`,
    });
    output = object;
  } catch (err) {
    console.error("[overview/synthesize] LLM failed:", err.message);
    // Fallback: render a minimal deterministic version so the page still loads.
    output = renderFallback({ headline, sinceLastChecked, thingsToWatch, wins, assessment, observed });
  }

  // Persist cache.
  await supabase
    .from("campaign_plans")
    .update({
      overview_synthesis: {
        content_hash: contentHash,
        synthesized_at: new Date().toISOString(),
        source_data_snapshot: { sinceLastChecked, thingsToWatch, wins, headline },
        output,
      },
    })
    .eq("id", plan.id);

  return { output, cache_hit: false, content_hash: contentHash };
}

/**
 * Pre-format observed metrics into LLM-friendly dollar strings.
 * Critical: the raw fields are in cents; passing them to the LLM as-is
 * has caused $506 to render as "$50,666". This function strips the
 * ambiguity by giving the LLM only formatted dollar strings.
 */
function formatObservedForLLM(observed) {
  // All money strings render with two decimals + comma grouping.
  // The LLM copies these verbatim, so any rounding here propagates to the UI.
  const fmtMoney = (cents) =>
    cents == null
      ? null
      : `$${(cents / 100).toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
  const dollars = fmtMoney;
  const dollarsRound = fmtMoney;

  // Anchor to active days (days the campaign actually spent), not days_running
  // (days since startTime). For a campaign that ran 100 days then went dormant
  // 100 more, days_running = 200 but days_active ≈ 100.
  const activeDays = observed.days_active != null && observed.days_active > 0
    ? observed.days_active
    : observed.days_running;

  return {
    active_days: activeDays,
    days_since_start: observed.days_running,
    days_dormant: observed.days_dormant,
    is_currently_running: (observed.days_dormant || 0) <= 7 && observed.last7_spend_cents > 0,
    total_spend: dollarsRound(observed.spend_cents),
    last_7_days_spend: dollarsRound(observed.last7_spend_cents),
    conversions_lifetime: observed.conversions,
    conversions_last_7_days: observed.last7_conversions,
    cost_per_conversion: dollars(observed.cpa_cents),
    roas_lifetime: observed.roas != null ? `${observed.roas.toFixed(2)}x` : null,
    ctr_pct: observed.ctr_pct != null ? `${observed.ctr_pct.toFixed(2)}%` : null,
    cpm: dollars(observed.cpm_cents),
    cost_per_click: dollars(observed.cpc_cents),
    frequency: observed.frequency != null ? `${observed.frequency.toFixed(2)}` : null,
    daily_budget: dollarsRound(observed.daily_budget_cents),
    note: "Conversions counts purchases/leads/registrations only. The campaign's 'Results' in Meta UI may be a different action type (e.g. link clicks for traffic campaigns) and could be larger.",
  };
}

function computeContentHash(input) {
  const ordered = JSON.stringify(input, Object.keys(input).sort());
  return createHash("sha256").update(ordered).digest("hex");
}

function renderFallback({ headline, sinceLastChecked, thingsToWatch, wins, assessment, observed }) {
  // Dormant / paused campaigns with empty detectors — build from assessment.
  const isInactive = assessment && (
    assessment.lifecycle_stage === "dormant" ||
    (observed?.days_dormant || 0) > 7 ||
    !sinceLastChecked.length && !thingsToWatch.length && !wins.length && observed?.spend_cents > 0
  );

  if (isInactive && assessment) {
    const days = observed?.days_dormant || 0;
    const headlineText = days > 30
      ? `This campaign hasn't spent in ${Math.round(days / 30)} months. ${assessment.headline || "Here's the postmortem."}`
      : assessment.headline || "Campaign is dormant.";

    const lifetimeBullets = [];
    if (observed?.spend_cents > 0) {
      const spendDollars = (observed.spend_cents / 100).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
      const activeDays = observed.days_active || observed.days_running || null;
      lifetimeBullets.push(activeDays
        ? `Spent $${spendDollars} over ${activeDays} active days`
        : `Spent $${spendDollars} while live`);
    }
    if (observed?.conversions > 0) {
      const cpaDollars = observed.cpa_cents > 0 ? (observed.cpa_cents / 100).toFixed(2) : null;
      lifetimeBullets.push(cpaDollars
        ? `${observed.conversions} conversions at $${cpaDollars} per conversion`
        : `${observed.conversions} conversions total`);
    }
    if (observed?.roas != null && observed.roas > 0) {
      lifetimeBullets.push(`Lifetime ROAS ${observed.roas.toFixed(2)}x`);
    }

    return {
      headline: headlineText,
      since_you_last_checked: lifetimeBullets,
      things_to_watch: assessment.primary_concern ? [assessment.primary_concern] : [],
      wins: observed?.roas > 1 || observed?.conversions >= 10
        ? [`Campaign generated ${observed.conversions} conversions during its run`]
        : [],
      what_blot_is_holding: assessment.recommendation || null,
    };
  }

  // Active-campaign fallback (original behavior)
  const headlineText = headline?.biggest_problem
    ? `${headline.biggest_problem.metric || "Performance"} needs attention.`
    : headline?.biggest_win
      ? `${headline.biggest_win.label} is performing well.`
      : "Campaign is performing in range.";

  return {
    headline: headlineText,
    since_you_last_checked: sinceLastChecked.map((f) => `${f.label}: ${f.threshold_label || "no change"}`),
    things_to_watch: thingsToWatch.map((f) => `${f.label}: ${f.threshold_label}`),
    wins: wins.map((w) => `${w.label}`),
    what_blot_is_holding: null,
  };
}
