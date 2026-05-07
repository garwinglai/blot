/**
 * Bulk Intake Controller — short-circuit path for plan generation.
 * When user submits all 5 intake answers at once, skip normal AI streaming
 * and go directly to propose_plan_document with pre-filled fields.
 */

import { randomUUID } from "crypto";
import { streamTextWithFallback } from "@/lib/ai/core";
import { buildToolsForMode } from "@/lib/ai/tools/buildToolsForMode";
import { prefillPlanFields } from "@/lib/ads/business/prefillPlanFields";
import { rollupMetricsFromCampaigns, buildCalibratedMetricsPayload } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { incrementUsage } from "@/lib/utils/rateLimit";
import { stripXmlFromContent } from "@/lib/utils/sanitizeContent";
import { refreshBenchmarksIfStale } from "@/lib/ads/business/benchmarkRefresh";
import { extractUserSignals } from "@/lib/ads/business/extractUserSignals";
import { resolveBenchmarks, deriveGeoRegion, deriveProductType, toAovBracket, toBudgetBracket } from "@/lib/ads/business/resolveBenchmarks";
import { getCampaigns } from "@/services/meta";
import { getPixelsForAdAccount } from "@/services/meta/pixel";
import { resolvePixel } from "@/lib/ads/business/pixelResolution";
import { getOrCreateWebsiteAudience } from "@/services/meta/customAudiences";
import { resolveCohortMetrics } from "@/lib/ads/business/resolveCohortMetrics";
import { buildPlanAlertsText } from "@/lib/ads/business/buildPlanAlerts";
import { buildPlanStructureText } from "@/lib/ads/business/buildPlanStructure";
import { logEvent } from "@/lib/utils/eventLog";

export async function runBulkIntakeController({
  controller,
  encoder,
  userMessage,
  intakeBulkAnswers,
  brandKit,
  businessProfile,
  supabase,
  userId,
  conversationId,
  conversation,
  userEmail,
  history,
  discoveryData = null,
}) {
  const safeEnqueue = (data) => {
    try {
      controller.enqueue(typeof data === "string" ? encoder.encode(data) : data);
      return true;
    } catch (_) {
      return false;
    }
  };
  const emitSSE = (event) => {
    try {
      controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
    } catch (_) {}
  };

  emitSSE({ type: "user_message", message: userMessage });
  emitSSE({ type: "thinking", step: "Building your campaign plan..." });
  refreshBenchmarksIfStale(supabase, userId).catch(() => {});

  // 1. Record all answers in a single batch DB write
  const existingMeta = conversation?.metadata || {};
  const intakeState = {
    status: "complete",
    answers: intakeBulkAnswers,
    completed_at: new Date().toISOString(),
  };
  await supabase
    .from("conversations")
    .update({
      metadata: { ...existingMeta, intake_state: intakeState },
      updated_at: new Date().toISOString(),
    })
    .eq("id", conversationId)
    .eq("user_id", userId);

  // 2. Separate additional notes from core intake answers
  const { additional_notes, ...coreAnswers } = intakeBulkAnswers;

  // 3. Resolve the active Meta integration up-front. Used by the auto-pull
  //    below, pixel landing-page fallback, and Website Custom Audience setup.
  //    Returns null when the user hasn't connected Meta — downstream blocks
  //    handle that gracefully and fall back to industry benchmarks.
  const { data: integration } = await supabase
    .from("user_integrations")
    .select("access_token, ad_account_id")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null)
    .limit(1)
    .maybeSingle();

  // 4. Auto-pull past Meta campaigns server-side and compute calibrated
  //    metrics. Replaces the legacy user-facing historical_data intake step.
  //    Fetch all campaigns with spend > 0, run rollupMetricsFromCampaigns to
  //    derive upper-funnel CPM + CTR via Bayesian blending with industry. CVR
  //    is stripped here (past Meta CVR is product-specific and unreliable as
  //    an account-wide signal); industry CVR fills the cascade. AOV comes
  //    from the brand_economics step.
  //
  //    Cached on conversation.metadata.calibrated_metrics_cache for 24h to
  //    avoid redundant Meta API calls on intake re-submission.
  const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
  // Bumped any time the rollup math changes shape so prior cache entries
  // are treated as misses. Must match the value in the calibrated-metrics
  // GET endpoint (src/app/api/conversations/[id]/calibrated-metrics/route.js).
  const CACHE_SCHEMA_VERSION = 7;
  const objectiveKey = coreAnswers.objective || "OUTCOME_LEADS";
  let calibratedMetrics = null;
  let autoPulledCampaignCount = 0;
  let autoPulledMatchedCount = 0;
  let cacheHit = false;
  let pastCampaigns = [];

  const cachedCalibration = existingMeta?.calibrated_metrics_cache;
  if (
    cachedCalibration?.fetched_at &&
    cachedCalibration.objective === objectiveKey &&
    cachedCalibration.schema_version === CACHE_SCHEMA_VERSION
  ) {
    const ageMs = Date.now() - new Date(cachedCalibration.fetched_at).getTime();
    if (ageMs < CACHE_TTL_MS) {
      calibratedMetrics = cachedCalibration.calibrated_metrics || null;
      autoPulledCampaignCount = cachedCalibration.campaign_count || 0;
      autoPulledMatchedCount = cachedCalibration.matched_count || 0;
      pastCampaigns = cachedCalibration.campaigns || [];
      cacheHit = true;
      console.info(
        `[BulkIntake] auto-pull: cache hit (age ${Math.round(ageMs / 60000)}m, ${autoPulledCampaignCount} campaigns)`
      );
    }
  }

  if (!cacheHit && integration?.access_token && integration?.ad_account_id) {
    try {
      const all = await getCampaigns(integration.access_token, integration.ad_account_id, {
        datePreset: "maximum",
      });
      pastCampaigns = (all || []).filter((c) => (c?.insights?.spend || 0) > 0);
      autoPulledCampaignCount = pastCampaigns.length;
      console.info(
        `[BulkIntake] auto-pull: fetched ${pastCampaigns.length} campaigns with spend (of ${all?.length || 0} total)`
      );

      if (pastCampaigns.length > 0) {
        const rollup = rollupMetricsFromCampaigns({ campaigns: pastCampaigns, currentObjective: objectiveKey });
        calibratedMetrics = buildCalibratedMetricsPayload(rollup, "past_campaigns");
        autoPulledMatchedCount = rollup.matchedObjectiveCount || 0;
        // Always strip past CVR — product-specific, not a reliable account
        // signal. Phase 2 will remove CVR blending from resolveCalibratedMetrics
        // entirely; until then this strip preserves the same outcome.
        if (calibratedMetrics) {
          calibratedMetrics = { ...calibratedMetrics, meta_cvr_pct: null };
        }
        console.info(
          `[BulkIntake] calibration: ${rollup.matchedObjectiveCount}/${rollup.campaignCount} matching, ` +
          `cpm=${rollup.blendedCpmCents} ctr=${rollup.blendedCtrPct} (cvr=industry)`
        );
      }

      // Persist cache (best-effort; failure does not block plan generation).
      const cachePayload = {
        objective: objectiveKey,
        calibrated_metrics: calibratedMetrics,
        campaign_count: autoPulledCampaignCount,
        matched_count: autoPulledMatchedCount,
        campaigns: pastCampaigns,
        fetched_at: new Date().toISOString(),
        schema_version: CACHE_SCHEMA_VERSION,
      };
      supabase
        .from("conversations")
        .update({
          metadata: { ...existingMeta, intake_state: intakeState, calibrated_metrics_cache: cachePayload },
        })
        .eq("id", conversationId)
        .eq("user_id", userId)
        .then(({ error }) => {
          if (error) console.warn("[BulkIntake] cache persist failed:", error.message);
        });
    } catch (err) {
      console.warn("[BulkIntake] auto-pull failed, falling back to industry:", err.message);
    }
  }

  // 5a. Pixel resolution + retargeting pool check.
  //     Source priority: intake pixel step (authoritative) → landing-page match
  //     fallback. Phase 4: the intake pixel step asks the user explicitly and
  //     persists the default to user_integrations.metadata.pixel_id, so we
  //     trust answers.pixel over any URL-matching heuristic.
  let resolvedPixel = null;
  let retargetingPool = null;

  const intakePixel = coreAnswers.pixel && !coreAnswers.pixel.skipped
    ? coreAnswers.pixel
    : null;

  if (intakePixel?.id) {
    resolvedPixel = { id: intakePixel.id, name: intakePixel.name || null };
  }

  // Landing-page fallback: only when the user didn't explicitly pick a pixel
  // at intake AND we still have a live Meta integration.
  if (!resolvedPixel && integration?.access_token) {
    try {
      const pixels = await getPixelsForAdAccount(integration.access_token, integration.ad_account_id);
      const landingPage = coreAnswers.product_details?.products?.[0]?.url || brandKit?.website_url || null;
      const resolution = resolvePixel(pixels, landingPage);
      if (resolution.pixel) {
        resolvedPixel = { id: resolution.pixel.id, name: resolution.pixel.name };
      }
    } catch (err) {
      console.warn("[BulkIntake] pixel resolution failed:", err.message);
    }
  }

  const hasPixel = !!resolvedPixel;

  // Retargeting pool via Website Custom Audience — needs a resolved pixel.
  if (resolvedPixel && integration?.access_token) {
    try {
      const wca = await getOrCreateWebsiteAudience(
        integration.access_token, integration.ad_account_id,
        { pixelId: resolvedPixel.id, retentionDays: 30 }
      );
      retargetingPool = { audienceId: wca.audienceId, approximateCount: wca.approximateCount };
      console.info(`[BulkIntake] WCA pool: ${wca.approximateCount} visitors (${wca.isNew ? "new" : "existing"})`);
    } catch (err) {
      console.warn("[BulkIntake] WCA check failed:", err.message);
    }
  }

  // 4b. Extract user signals from conversation history (rule-based, no LLM call)
  const userSignals = extractUserSignals(history);

  // 4c. Resolve benchmarks via 3-layer hierarchy (platform > industry > cross-industry).
  //     Resolve once here and pass through to both prefillPlanFields and proposePlanDocument.
  let resolvedBenchmarks = null;
  try {
    const geo = coreAnswers.geo || { country: "US", states: [] };
    // AOV moved off the per-product intake step. Source it from the new
    // brand-economics step (intake source of truth) with a brand-kit fallback
    // for legacy / programmatic intakes that bypassed the step.
    const quickAovCents = coreAnswers.brand_economics?.aov_cents
      ?? brandKit?.aov_cents
      ?? null;
    const budgetAnswer = coreAnswers.budget || {};
    // Intake always sends dailyCents (totalBudgetCents / 7). Fallback to
    // deriving from total is kept for safety but shouldn't fire in practice.
    const quickDailyCents = budgetAnswer.dailyCents
      || (budgetAnswer.totalBudgetCents ? Math.round(budgetAnswer.totalBudgetCents / 7) : null)
      || 3000;
    const blotObjective = coreAnswers.objective
      ? ({ OUTCOME_SALES: "SALES", OUTCOME_LEADS: "LEADS", OUTCOME_TRAFFIC: "TRAFFIC", OUTCOME_AWARENESS: "AWARENESS", OUTCOME_ENGAGEMENT: "ENGAGEMENT" }[coreAnswers.objective] || "LEADS")
      : "LEADS";

    resolvedBenchmarks = await resolveBenchmarks({
      supabase,
      adPlatform: "meta",
      industry: brandKit?.industry || businessProfile?.industry || null,
      aovCents: quickAovCents,
      dailyBudgetCents: quickDailyCents,
      objective: blotObjective,
      geoRegion: deriveGeoRegion(geo),
    });
    console.info(`[BulkIntake] benchmarks resolved: source=${resolvedBenchmarks.source}, confidence=${resolvedBenchmarks.confidence}`);
  } catch (err) {
    console.warn("[BulkIntake] benchmark resolution failed, falling back to industry:", err.message);
  }

  // 4e. Query product learnings for the selected product (accumulated cross-campaign data)
  // Phase 4C: prefer products.id UUID (dbId) from intake; fall back to name match.
  // `products[0].id` is the shopify_product_id (e.g. "manual-<ts>"), not a UUID —
  // so we use `dbId` (the real products table primary key) when present, and
  // fall back to name lookup for older intake shapes that didn't plumb dbId.
  // Filter to completed assessments only — in-progress rows are half-baked and
  // would poison the confidence math in applyProductLearnings.
  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  let pastLearnings = null;
  try {
    const productFromIntake = coreAnswers.product_details?.products?.[0] || null;
    const productName = productFromIntake?.name
      || coreAnswers.products?.productName || null;

    // dbId is the preferred source — it's the products.id UUID. id can be a
    // shopify_product_id string; only use it if it happens to be a UUID.
    let productId = null;
    if (productFromIntake?.dbId && UUID_PATTERN.test(productFromIntake.dbId)) {
      productId = productFromIntake.dbId;
    } else if (productFromIntake?.id && UUID_PATTERN.test(productFromIntake.id)) {
      productId = productFromIntake.id;
    }

    if (!productId && productName) {
      const { data: product } = await supabase
        .from("products")
        .select("id")
        .eq("user_id", userId)
        .ilike("title", productName)
        .limit(1)
        .maybeSingle();
      productId = product?.id || null;
    }

    if (productId || productName) {
      let learningsQuery = supabase
        .from("product_learnings")
        .select("campaign_number, winning_angles, losing_angles, audience_insights, actual_metrics, projected_metrics, variance, cpa_change_pct, roas_change_pct, blot_assessment, blot_next_recommendation, objective, optimization_event, daily_budget_cents, duration_days, created_at")
        .eq("user_id", userId)
        .in("blot_assessment", ["complete", "complete_early_stop"])
        .order("created_at", { ascending: false })
        .limit(5);

      if (productId) {
        learningsQuery = learningsQuery.eq("product_id", productId);
      }

      const { data: learnings } = await learningsQuery;
      if (learnings && learnings.length > 0) {
        pastLearnings = learnings;
        console.info(`[BulkIntake] Found ${learnings.length} completed product learnings for "${productName || productId}"`);
      }
    }
  } catch (err) {
    console.warn("[BulkIntake] product learnings query failed:", err.message);
  }

  // 4f. Resolve Phase 3 customer list audience IDs + Phase 2 cohort metrics
  //     before prefilling, so the Phase 4 plan builder has the full picture.
  //     Degrades to null when data isn't available (no customer list, no
  //     Shopify, etc.) — Phase 4 builders handle null gracefully.
  const customerListAudiences = await resolveCustomerListAudiences(
    coreAnswers.customer_list,
    supabase,
    userId,
  );
  const cohortMetrics = await resolveCohortMetricsForPlan(
    coreAnswers,
    supabase,
    userId,
  );

  // Honor the intake budget step's "Use past campaign data" toggle. When the
  // user turned it off, the simulator's projected CPA was industry-only — so
  // plan-gen, predictions, and viability must all use industry-only too or
  // the plan output will diverge from the budget the user committed to.
  // Cache stays populated either way (the toggle is a per-submission opt-out,
  // not a delete). pastCampaigns is left intact because it drives the user's
  // experience-level inference, which is separate from the metrics blend.
  const usePastData = coreAnswers.budget?.usePastData ?? true;
  const effectiveCalibratedMetrics = usePastData ? calibratedMetrics : null;
  if (!usePastData && calibratedMetrics) {
    console.info(`[BulkIntake] usePastData toggle off — skipping calibration blend (had ${autoPulledMatchedCount}/${autoPulledCampaignCount} campaigns)`);
  }

  // 4g. Pre-fill deterministic fields from intake answers + brand kit + calibrated metrics.
  //     AOV is sourced from the brand_economics step (with brandKit fallback);
  //     the legacy historical-step AOV override path was removed alongside
  //     the historical_data intake step.
  const prefilled = prefillPlanFields(coreAnswers, brandKit, {
    calibratedMetrics: effectiveCalibratedMetrics, hasPixel, resolvedPixel, retargetingPool, resolvedBenchmarks, pastLearnings,
    customerListAudiences,
    cohortMetrics,
    pastCampaigns,
  });

  // Observability — flag when the intake guardrail failed to block an
  // unsupported objective (Traffic / Awareness / Engagement) before it
  // reached Phase 4. `plan_version: null` on the prefilled output means the
  // Phase 4 builder didn't run; for supported objectives it should always
  // be "4.0". Log so we can monitor guardrail coverage.
  if (!prefilled.plan_version && prefilled.objective) {
    await logEvent({
      level: "warn",
      source: "bulk-intake-controller",
      eventType: "intent.blocked_unsupported_objective",
      message: `Phase 4 skipped unsupported objective ${prefilled.objective} — guardrail bypass`,
      context: { objective: prefilled.objective },
      userId,
    });
  }

  // 5. Build plan-only tools — calibratedMetrics and audienceConfig flow through context
  // (not LLM args) so the persisted predictions reflect the same source as the prefill.
  const tools = buildToolsForMode("plan", {
    brandKit,
    businessProfile,
    supabase,
    userId,
    emitSSE,
    conversationId,
    requestImageUrls: [],
    userMessage: "Generate campaign plan from intake answers",
    calibratedMetrics: effectiveCalibratedMetrics,
    audienceConfig: prefilled.audience_config || null,
    userSignals,
    resolvedBenchmarks,
    pastLearnings,
    learningSummary: prefilled.learning_summary || null,
    // Phase 4: v4.0 fragment from prefillPlanFields. The tool merges these
    // into plan_data so Phase 5 UI + Phase 8 push can read the v4 shape.
    prefilled,
  });
  const planOnlyTools = { propose_plan_document: tools.propose_plan_document };

  // 5. Format conversation history as context (capped at last 30 messages)
  let conversationContext = "";
  const validHistory = (history || []).filter(m => m.content && m.content.trim());
  const relevant = validHistory.slice(-31, -1); // last 30 before the submit message
  if (relevant.length > 0) {
    const formatted = relevant
      .map(m => `${m.role === "user" ? "User" : "Blot"}: ${m.content}`)
      .join("\n\n");
    conversationContext = `\n\n## Prior Conversation\nThe user had the following conversation before submitting their intake answers. Reflect on any strategy, creative angles, audience insights, product focus, hooks, tone preferences, budget reasoning, or constraints discussed. Use these to inform your plan — the plan should feel like a natural continuation of this conversation, not a generic template.\n\n${formatted}`;
    console.log(`[plan] Injecting ${relevant.length} messages as conversation context`);
  }

  // 6. Build system prompt with pre-filled fields
  const answersContext = Object.entries(coreAnswers)
    .map(([q, a]) => `${q}: ${JSON.stringify(a)}`)
    .join("\n");

  const notesBlock = additional_notes
    ? `\n\nADDITIONAL USER NOTES (incorporate into plan strategy and creative):\n"${additional_notes}"`
    : "";

  const learningsBlock = pastLearnings && pastLearnings.length > 0
    ? `\n\n## Past Campaign Learnings for This Product\n${pastLearnings.map((l, i) => {
        const num = l.campaign_number || (pastLearnings.length - i);
        const cpa = l.actual_metrics?.cpa_cents ? `$${(l.actual_metrics.cpa_cents / 100).toFixed(2)}` : "N/A";
        const roas = l.actual_metrics?.roas ? `${l.actual_metrics.roas}x` : "N/A";
        const status = l.blot_assessment === "complete" ? "completed"
          : l.blot_assessment === "complete_early_stop" ? "stopped early"
          : "in progress";
        const winners = l.winning_angles?.length > 0 ? `Winners: ${l.winning_angles.join(", ")}` : "";
        const losers = l.losing_angles?.length > 0 ? `Losers: ${l.losing_angles.join(", ")}` : "";
        const cpaDelta = l.cpa_change_pct != null ? ` (${l.cpa_change_pct > 0 ? "+" : ""}${l.cpa_change_pct}% vs prior)` : "";
        const roasDelta = l.roas_change_pct != null ? ` (${l.roas_change_pct > 0 ? "+" : ""}${l.roas_change_pct}% vs prior)` : "";
        return `Campaign ${num} (${status}): CPA ${cpa}${cpaDelta}, ROAS ${roas}${roasDelta}. ${winners} ${losers} ${l.blot_next_recommendation || ""}`.trim();
      }).join("\n")}\n\nUse these learnings: double down on winning angles, avoid losing angles, and factor trajectory into projections.`
    : "";

  const discoveryBlock = discoveryData
    ? `\n\n## Campaign Context (from discovery)\n- Why: ${discoveryData.campaignContext}${discoveryData.offer ? `\n- Offer: ${discoveryData.offer}` : ""}${discoveryData.hasDeadline ? `\n- Deadline: ${discoveryData.deadline || "Time-sensitive"}` : ""}\nSummary: ${discoveryData.summary}\n\nUse this strategic context to inform the campaign name, hypothesis, rationale, creative angles, and urgency.`
    : "";

  const planSystem = `You are Planner Blot, a campaign planning specialist. The user completed all intake questions. Here are their answers:
${answersContext}

Brand: ${brandKit?.business_name || "Unknown business"}
Website: ${brandKit?.website_url || "Not provided"}
${notesBlock}${discoveryBlock}${learningsBlock}${conversationContext}

USE THESE PRE-FILLED VALUES EXACTLY (do not change these):
${JSON.stringify(prefilled, null, 2)}

Call propose_plan_document with the pre-filled values above. You MUST pass these
deterministic fields straight through (do not invent or modify):
- objective, budget_cents, budget_period, schedule
- margin_percent, aov_cents (from prefilled — never guess)
- product_focus, image_urls, product_groups
- user_goal_label, user_inferred_goal
- expected_cpa_cents, expected_cpa_confidence (from prefilled — Phase 4C learning blend)
- suggested_angle, suggested_angle_rationale (from prefilled — historical winner for this product)

All strategy fields (decision_whys, learning_phase, game_plan, creative_capacity)
are computed deterministically by the tool — do NOT generate them yourself.
Creative fields (hooks, headlines, copy) are generated after plan approval —
do NOT include them in this call.`;

  // 6. Force AI to call propose_plan_document
  let planDocument = null;
  let fullContent = "";
  let tokens = { prompt: 0, completion: 0, total: 0 };

  try {
    const { result } = streamTextWithFallback("chat", {
      system: planSystem,
      messages: [{ role: "user", content: "Generate my campaign plan." }],
      tools: planOnlyTools,
      toolChoice: { type: "tool", toolName: "propose_plan_document" },
      maxSteps: 1,
      maxTokens: 16000,
      // Disable extended thinking — Anthropic rejects forced toolChoice with thinking enabled
      providerOptions: {
        anthropic: { thinking: { type: "disabled" } },
      },
    });

    for await (const part of result.fullStream) {
      if (part.type === "tool-call") {
        console.info(`[BulkIntake] tool-call: ${part.toolName}`, JSON.stringify(part.input || part.args || {}).slice(0, 500));
      } else if (part.type === "tool-result") {
        const output = typeof part.output === "string" ? part.output : JSON.stringify(part.output);
        try {
          const parsed = JSON.parse(output);
          if (part.toolName === "propose_plan_document" && parsed.plan_id) {
            planDocument = { plan_id: parsed.plan_id, plan_data: parsed.plan_data, campaign_entity_id: parsed.campaign_entity_id, campaign_name: parsed.campaign_name };
            emitSSE({ type: "plan_document", data: planDocument });
            emitSSE({ type: "thinking_done" });
            console.info(`[BulkIntake] Plan document created: ${parsed.plan_id}`);
          } else if (parsed.error) {
            // The tool returned a structured scope/validation error rather than
            // throwing. parsed.say_to_user is the polite user-facing explanation;
            // pipe it through the same chunk SSE the success path uses so it
            // appears as Blot's reply in chat instead of falling through to the
            // generic "I ran into an issue" fallback.
            console.error(`[BulkIntake] propose_plan_document error: ${parsed.error}`);
            if (parsed.say_to_user) {
              fullContent += parsed.say_to_user;
              emitSSE({ type: "chunk", content: parsed.say_to_user });
            }
            await logEvent({
              level: "warn",
              source: "bulk-intake-controller",
              eventType: "plan_generation.tool_returned_error",
              message: `propose_plan_document returned error: ${parsed.error}`,
              context: {
                error_code: parsed.error,
                tool_name: part.toolName,
                conversation_id: conversationId,
                surfaced_to_user: !!parsed.say_to_user,
              },
              userId,
            });
          }
        } catch (parseErr) {
          console.error(`[BulkIntake] Failed to parse tool-result output:`, parseErr.message, "Raw output:", output.slice(0, 500));
          await logEvent({
            level: "error",
            source: "bulk-intake-controller",
            eventType: "plan_generation.tool_result_parse_failed",
            message: `Failed to parse tool-result output: ${parseErr.message}`,
            context: {
              tool_name: part.toolName,
              conversation_id: conversationId,
              raw_output_preview: output.slice(0, 500),
            },
            userId,
          });
        }
      } else if (part.type === "tool-error") {
        // Tool execute() threw an exception — surface it instead of silently swallowing.
        const errMsg = part.error?.message || part.error?.toString() || JSON.stringify(part.error);
        console.error(`[BulkIntake] tool-error in ${part.toolName}:`, errMsg);
        if (part.error?.stack) console.error(part.error.stack);
        await logEvent({
          level: "error",
          source: "bulk-intake-controller",
          eventType: "plan_generation.tool_threw",
          message: `Tool ${part.toolName} threw: ${errMsg}`,
          context: {
            tool_name: part.toolName,
            conversation_id: conversationId,
            stack: part.error?.stack || null,
          },
          userId,
        });
      } else if (part.type === "error") {
        const errMsg = part.error?.message || part.error?.toString() || JSON.stringify(part.error);
        console.error(`[BulkIntake] stream error:`, errMsg);
        if (part.error?.stack) console.error(part.error.stack);
        await logEvent({
          level: "error",
          source: "bulk-intake-controller",
          eventType: "plan_generation.stream_error",
          message: `Stream error during plan generation: ${errMsg}`,
          context: {
            conversation_id: conversationId,
            stack: part.error?.stack || null,
          },
          userId,
        });
      } else if (part.type === "text-delta") {
        fullContent += part.text;
        emitSSE({ type: "chunk", content: part.text });
      }
    }

    const usage = await result.usage;
    tokens = {
      prompt: usage?.promptTokens || 0,
      completion: usage?.completionTokens || 0,
      total: usage?.totalTokens || 0,
    };
  } catch (err) {
    console.error("[BulkIntake] Plan generation failed:", err.message);
    await logEvent({
      level: "error",
      source: "bulk-intake-controller",
      eventType: "plan_generation.failed",
      message: `Plan generation failed: ${err.message}`,
      context: {
        conversation_id: conversationId,
        stack: err.stack || null,
      },
      userId,
    });
  }

  // When a plan was created, always use the deterministic header line. The
  // structured cards below (CampaignLinkCard, PlanAlertsCard, PlanStructureCard)
  // carry the full context, so any AI-generated prose would be redundant.
  if (planDocument) {
    fullContent = "Generated your campaign plan. Review, ask questions, or make changes in chat.";
    emitSSE({ type: "chunk", content: fullContent });
  } else if (!fullContent.trim()) {
    fullContent = "I ran into an issue generating your plan. Let me know if you'd like to try again.";
    emitSSE({ type: "chunk", content: fullContent });
  }

  fullContent = stripXmlFromContent(fullContent);
  if (tokens.total > 0) incrementUsage("chat_tokens", tokens.total, userEmail);

  // Build message metadata. plan_alerts_text + plan_structure_text are
  // deterministic markdown sections built from the plan_data we just
  // generated — they render as normal AI text below CampaignLinkCard.
  const planAlertsText = planDocument ? buildPlanAlertsText(planDocument.plan_data) : "";
  const planStructureText = planDocument ? buildPlanStructureText(planDocument.plan_data) : "";
  const messageMetadata = {
    mode: "plan",
    ...(planDocument && {
      plan_id: planDocument.plan_id,
      plan_data: planDocument.plan_data,
      campaign_entity_id: planDocument.campaign_entity_id,
      campaign_name: planDocument.campaign_name,
      plan_alerts_text: planAlertsText,
      plan_structure_text: planStructureText,
    }),
  };

  const optimisticMessage = {
    id: `temp-${randomUUID()}`,
    conversation_id: conversationId,
    role: "assistant",
    content: fullContent,
    tokens_prompt: tokens.prompt,
    tokens_completion: tokens.completion,
    tokens_total: tokens.total,
    created_at: new Date().toISOString(),
    metadata: messageMetadata,
  };

  try {
    safeEnqueue(encoder.encode(`data: ${JSON.stringify({ type: "done", message: optimisticMessage, tokens })}\n\n`));
    controller.close();
  } catch (_) {}

  // Persist in background
  supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: fullContent,
      tokens_prompt: tokens.prompt,
      tokens_completion: tokens.completion,
      tokens_total: tokens.total,
      metadata: messageMetadata,
    })
    .select()
    .single()
    .then(({ error }) => {
      if (error) console.error("Failed to save assistant message:", error);
    });

  // Update conversation metadata with active plan
  const convUpdates = {
    total_tokens: (conversation.total_tokens || 0) + tokens.total,
    updated_at: new Date().toISOString(),
  };
  if (planDocument?.plan_id) {
    const { data: freshConv } = await supabase
      .from("conversations")
      .select("metadata")
      .eq("id", conversationId)
      .single();
    convUpdates.metadata = {
      ...(freshConv?.metadata || conversation.metadata || {}),
      active_plan_id: planDocument.plan_id,
    };
  }
  supabase.from("conversations").update(convUpdates).eq("id", conversationId).then(() => {});
}

/**
 * Resolve the Phase 3 audience IDs for the customer list the user uploaded
 * during intake. Reads from the customer_lists DB row — the intake payload
 * already carries these after the Phase 7 update to finalizeList, but we
 * re-fetch defensively in case the payload is stale (list was resynced
 * between intake and plan generation).
 *
 * Returns null when there's no list or it hasn't been uploaded to Meta yet.
 * Phase 4 builders accept null and skip lookalike signals / exclusions.
 */
async function resolveCustomerListAudiences(customerListAnswer, supabase, userId) {
  if (!customerListAnswer?.listId || customerListAnswer.skipped) return null;

  try {
    const { data } = await supabase
      .from("customer_lists")
      .select("id, name, past_customers_audience_id, value_based_audience_id, lookalike_audience_id, lookalike_source, lookalike_countries")
      .eq("id", customerListAnswer.listId)
      .eq("user_id", userId)
      .maybeSingle();

    if (!data?.past_customers_audience_id) return null;
    return {
      past_customers_audience_id: data.past_customers_audience_id,
      value_based_audience_id: data.value_based_audience_id,
      lookalike_audience_id: data.lookalike_audience_id,
      lookalike_source: data.lookalike_source,
      lookalike_countries: data.lookalike_countries || [],
      list_name: data.name,
    };
  } catch (err) {
    console.warn("[BulkIntake] resolveCustomerListAudiences failed:", err.message);
    return null;
  }
}

/**
 * Resolve product-cohort metrics for the advertised product. Requires an
 * active Shopify integration and a product selection in intake. Returns
 * null when either is missing — Phase 4 builders fall through to prospecting-
 * only plans when cohort is null.
 */
async function resolveCohortMetricsForPlan(coreAnswers, supabase, userId) {
  const productId = coreAnswers.product_details?.products?.[0]?.id
    || coreAnswers.product_pick?.productId
    || null;
  if (!productId) return null;

  try {
    const { data } = await supabase
      .from("user_integrations")
      .select("access_token, metadata")
      .eq("user_id", userId)
      .eq("platform", "shopify")
      .eq("is_active", true)
      .maybeSingle();
    if (!data?.access_token || !data?.metadata?.shop_domain) return null;
    return await resolveCohortMetrics({
      productId,
      shopDomain: data.metadata.shop_domain,
      shopifyAccessToken: data.access_token,
      userId,
    });
  } catch (err) {
    console.warn("[BulkIntake] resolveCohortMetricsForPlan failed:", err.message);
    return null;
  }
}
