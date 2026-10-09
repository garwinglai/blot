/**
 * Campaign analyzer — orchestrator (the one analysis brain).
 *
 * Both surfaces call this: on-demand (Report tab "Reanalyze" + chat) and the daily
 * cron. It runs the three-step pipeline and writes into the EXISTING persistence
 * tables (campaign_health_scores, diagnosis_results, lifecycle_actions) so the
 * Report tab (useCampaignHealth), the approve/deny + execute-on-Meta path
 * (PATCH /api/lifecycle-actions), cross-session chat continuity, and notifications
 * all work for free. No schema change.
 *
 * Pipeline:  fetch (live Meta) → gatherFacts (deterministic) → reason (1 LLM)
 *            → guard (resolve refs, drop unsafe/incoherent) → persist.
 */

import { fetchFreshCampaignData, replayRange } from "@/services/analysis/fetchFreshData";
import { morningCheckFirst } from "@/services/analysis/morningCheck/morningCheckFirst";
import { fetchCampaignBreakdownRows } from "@/services/analysis/syncMetrics";
import { resolveCreativeFrames } from "@/services/meta/ads/resolveCreativeFrames";
import { resolveImageBytes } from "./imageBytes";
import { resolveLandingPageAudits } from "./landingPageAudits";
import { toReportLandingPages, stampPageAudits, pageAuditPatches } from "./landingPageLinks";
import { campaignDestination } from "./pageSpeed";
import { readSpeed, primeSpeed, ROUTINE_WAIT_MS, RECHECK_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { gatherFacts, isRecordableLearning } from "./gatherFacts";
import { reason, streamReason, leanFactsForPrompt, splitRead } from "./reason";
import { guardRecommendations } from "./guard";
import { upsertDiagnoses } from "@/services/analysis/upsertRows";
import { persistCampaignLedger } from "@/services/analysis/persistLedger";
import { recordMorningCheck } from "@/services/analysis/morningCheck/recordMorningCheck";
import { maybeCrystallizeLearnings } from "@/services/analysis/crystallizeLearnings";
import { measureActionOutcomes } from "@/services/analysis/measureActionOutcomes";
import { fetchPriorKnowledgeForProduct } from "@/services/analysis/fetchPriorKnowledge";
import { upsertLifecycleResults, lifecycleDedupeKey } from "@/services/analysis/lifecycleUpsert";
import { cohortFromFresh, summarizeAdWinners } from "@/services/analysis/evaluateAdWinners";
import { fetchCreativeLedger, formatCreativeLedger } from "@/services/analysis/creativeLedger";
import { upsertLedgerItems, ledgerDedupeKey } from "@/services/analysis/ledgerUpsert";
import { loadConfirmedFacts, buildLedgerContinuity } from "./confirmedFacts";
import { buildPlanSummary } from "./planSummary";
import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { buildFunnelVsPlan } from "./funnelVsPlan";
import { reconcilePlanBudgets } from "@/services/analysis/reconcilePlanBudgets";
import { detectDrift, recentDrift } from "@/services/analysis/drift/planDrift";
import { planChangeLedger } from "@/lib/ads/plan/planChangeLedger";
import { recordDrift } from "@/services/analysis/drift/recordDrift";
import { measureCampaign } from "./measurement";
import { persistLivingState } from "./persistLivingState";
import { funnelEstimator } from "@/lib/ai/agents/strategist/funnelEstimator";
import { profileForObjective } from "./objectiveProfiles";
import { getBusinessEconomics } from "@/lib/db/businessEconomics";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { daysSince } from "@/lib/utils/dateFormat";
import { outcomeReadyDays } from "@/services/analysis/actionMonitorWindows";
import { evaluateScaleReadiness } from "@/playbooks/scalingDecisionPlaybook";
import { buildSyntheticFresh, syntheticContext, syntheticEntity, syntheticRawPlan, isSyntheticCampaignId, syntheticEnabled } from "./__fixtures__/syntheticCampaign";
import { runWithUsageMeter } from "@/lib/billing/usageContext";

// Objective profile key → Meta optimization event (context for the estimator).
const OPT_EVENT = {
  sales: "PURCHASE",
  leads: "LEAD",
  traffic: "LINK_CLICKS",
  engagement: "POST_ENGAGEMENT",
  awareness: "REACH",
  app: "APP_INSTALLS",
};

/**
 * @param {object} args
 * @param {object} args.adminClient   - Supabase admin client (RLS bypass, matches cron writers)
 * @param {string} args.userId
 * @param {string} args.accessToken   - Meta access token
 * @param {string} args.metaCampaignId
 * @param {object} [args.campaign]     - campaigns row { id, name, product_id } if already resolved
 * @param {boolean} [args.morningCheck] - the daily agent: check first, full read only when the
 *   check asks for one (or there is no recent full read). See morningCheck/morningCheckFirst.
 * @param {object} [args.replay]       - EVAL ONLY. `{ asOf, priorAnalyses, meter, skipReason }`: read the campaign
 *   as it stood on the morning of `asOf`, take continuity from the replay's own earlier reads
 *   (never from reads written after `asOf`), bill `meter`, and WRITE NOTHING: every step that
 *   persists is skipped and the read is returned before the save (`skipReason` stops before the model
 *   call and returns only `{ facts, reasonCtx }`). The process clock must also be
 *   set to that morning by the caller (scripts/agent-eval/replay.mjs does).
 * @returns {Promise<{ ok, campaign_id, campaign_entity_id, headline, summary, composite_health, status, error? }>}
 */
export async function analyzeCampaign(args) {
  // Meter the WHOLE analysis, not just the headline reasoning call. The Opus read
  // gets an explicit meter below, but the pipeline also runs the funnel estimator
  // (and anything added later) — those were billing nobody. A request-scoped meter
  // means every LLM call under this pipeline is attributed by construction, which
  // is the only version that stays correct as the pipeline grows.
  return runWithUsageMeter(analysisMeter(args) || null, () => analyzeCampaignImpl(args));
}

/**
 * Who pays for this read.
 *
 * ⚠️ `publicSource` MEANS BLOT PAYS, AND IT HAS TO WIN OVER `userId`. The activation
 * analysis is run for a real signed-up user, so the userId is present and correct for
 * everything else — persistence, tenancy, the report link — and only the BILLING is
 * Blot's. A meter that carried both would debit them, because everything downstream
 * keys "should I charge?" off `meter.userId`. So this returns one or the other, never
 * a merge. See usageContext.js.
 */
function analysisMeter({ adminClient, userId, publicSource, replay } = {}) {
  // A replay is billed to the eval's own comped meter, never to the campaign's owner.
  if (replay) return replay.meter;
  if (!adminClient) return undefined;
  if (publicSource) return { publicSource, supabase: adminClient, action: "analysis" };
  return userId ? { userId, supabase: adminClient, action: "analysis" } : undefined;
}

async function analyzeCampaignImpl({ adminClient, userId, accessToken, metaCampaignId, campaign = null, onEvent = null, timeZone = null, isRecheck = false, publicSource = null, replay = null, morningCheck = false }) {
  // Synthetic dev/test specimen — a fake LIVE campaign that flows through the REAL
  // pipeline (gatherFacts → reason → persist) with the live-Meta inputs faked. Gated by
  // a sentinel id AND ENABLE_SYNTHETIC_CAMPAIGNS=1 so it can never touch a real campaign.
  const synthetic = isSyntheticCampaignId(metaCampaignId) && syntheticEnabled();

  // 1. Resolve the campaign entity (UUID for the report link) + business context.
  const entity = campaign || (synthetic ? syntheticEntity() : await resolveCampaign(adminClient, userId, metaCampaignId));

  // 2. Gather the inputs. Live path fetches Meta + DB in parallel; the synthetic path
  //    feeds the fixture straight in (no Meta, no DB benchmark estimator).
  let fresh, ctx, objective, business;
  // Changes made in Ads Manager, for the reasoning call. Read from the ledger rather
  // than from this run's findings — see recentDrift for why that distinction matters.
  let changedOutsideBlot = [];
  // Who has touched this campaign at all — the owner in Blot's own editor, someone in Ads
  // Manager, or Blot. `changedOutsideBlot` covers only the three settings detectDrift watches,
  // so without this a budget the owner edited in the brief reads exactly like one that drifted.
  let changesOnRecord = [];
  let destinationUrl = Promise.resolve(null);
  if (synthetic) {
    fresh = buildSyntheticFresh();
    ctx = syntheticContext();
    objective = fresh.campaignDetail.objective;
    // The synthetic campaign carries a Blot-built plan (run through the REAL extractor) so the
    // plan-vs-actual read is dogfoodable end to end without touching a live campaign.
    business = { context: ctx, note: null, product: { name: "Glow Serum", type: "Skincare", price_cents: ctx.price_cents, margin_pct: ctx.margin_pct }, plan: buildPlanSummary(syntheticRawPlan()) };
  } else {
    // Breakdowns are pulled LIVE from Meta (lifetime), same source as the chat analyst.
    // The canonical verdict reads a RECENT window (last 14 days, the way Meta judges) and
    // widens to lifetime when 14 days is too thin. Force all-time with ANALYSIS_LIFETIME_VERDICT=1.
    const recentVerdict = process.env.ANALYSIS_LIFETIME_VERDICT !== "1";
    const [biz, freshInitial, breakdowns] = await Promise.all([
      resolveBusinessContext(adminClient, userId, entity),
      fetchFreshCampaignData(accessToken, metaCampaignId, { ...(recentVerdict ? { window: "last_14d" } : {}), asOf: replay?.asOf }),
      fetchCampaignBreakdownRows(accessToken, metaCampaignId, userId, replay ? { timeRange: replayRange("maximum", replay.asOf) } : {}),
    ]);
    if (!freshInitial) return fail(entity, metaCampaignId, "Could not reach Meta for this campaign.");
    business = biz;
    fresh = freshInitial;
    fresh.breakdowns = breakdowns;
    objective = fresh.campaignDetail?.objective || null;
    // Resolve the destination and start measuring it at the FIRST moment it is
    // knowable, not in the enrichment batch far below. A cold Lighthouse pass is the
    // slowest single call in the analysis and it needs nothing but the ads, so
    // everything between here and there — the benchmark estimator's own LLM round
    // trip, the ledger writes, the creative fetch — is time it can already be
    // running. Free runway, unlike making the owner wait longer. Widening the window
    // later cannot change the destination, so the first read of the ads is the right
    // one to start from.
    destinationUrl = campaignDestination(accessToken, { ads: fresh.adSummaries || [] }).catch(() => null);
    // ⚠️ `force` ON A RE-CHECK, or the prime skips a stored reading that is still
    // fresh and the whole measurement starts 10 seconds late — on the one run where
    // the owner is actually waiting for a NEW number.
    destinationUrl.then((u) => primeSpeed(u, { force: isRecheck })).catch(() => {});
    // ⚠️ A BUDGET CHANGED IN ADS MANAGER IS RECONCILED HERE, before anything reads the
    // plan. Blot mirrors its own budget moves into plan_data; a change made directly in
    // Meta had nothing doing that, so the plan stayed stale and this very read would hand
    // the model the live budget in the facts and the old one in the plan block. Costs no
    // extra Meta call — the fetch above already carries both budgets — and no query at
    // all unless something actually drifted.
    // ⚠️ Every step from here to the facts WRITES (plan budgets, drift, ledger, learnings,
    // outcomes), so a replay skips them all. It reads history; it must never rewrite it.
    if (!replay) try {
      const drift = await reconcilePlanBudgets(adminClient, {
        planRow: business.planRow,
        metaCampaignId,
        campaignDetail: fresh.campaignDetail,
        adSetSummaries: fresh.adSetSummaries,
      });
      // Rebuilt from the corrected object, so the plan block the analyzer reads says
      // what is running rather than what was planned.
      if (drift.reconciled) business.plan = buildPlanSummary(business.planRow.plan_data, business.ownerFacts);
    } catch (err) {
      console.warn("[analysis] budget reconcile failed:", err?.message);
    }

    // Fields that are NOT reconciled, only noticed. Bid strategy is the plan's own
    // decision, so Meta's version does not overwrite it — the gap between what was
    // intended and what is running is the thing worth showing. Recorded once per
    // change rather than once per run: see planDrift for why that needs a ledger.
    if (!replay) try {
      const drifts = detectDrift({
        planData: business.planRow?.plan_data,
        auditLog: business.planRow?.audit_log,
        metaCampaignId,
        campaignDetail: fresh.campaignDetail,
        adSetSummaries: fresh.adSetSummaries,
        adSummaries: fresh.adSummaries,
        knownAdIds: await fetchKnownAdIds(adminClient, userId, business.planRow?.id),
      });
      if (drifts.length) await recordDrift(adminClient, business.planRow, drifts);
      // recordDrift has just pushed today's entries into the in-memory log, so this
      // one read covers both what changed today and what changed in the weeks before.
      changedOutsideBlot = recentDrift(business.planRow?.audit_log);
      changesOnRecord = planChangeLedger(business.planRow?.audit_log);
    } catch (err) {
      console.warn("[analysis] drift detection failed:", err?.message);
    }
    const industryBenchmark = await resolveProductBenchmark({
      context: business.context,
      campaignDetail: fresh.campaignDetail,
      metaObjective: objective,
      isoDate: new Date().toISOString().slice(0, 10),
    });
    // `plan_objective` is the last link in resolveObjectiveProfile's recovery chain:
    // Blot wrote this plan, so it is our own record of what we asked Meta for. It was
    // already being fed to the analyzer as prose in the plan block while gatherFacts
    // guessed Sales, which is the whole shape of the 2026-08-26 bug.
    ctx = {
      ...business.context,
      industry_benchmark: industryBenchmark,
      plan_objective: business.plan?.objective || null,
    };
    // Widen the window to lifetime when the recent read is too thin to judge.
    const probe = gatherFacts(fresh, ctx);
    if (recentVerdict && (probe.status === "no_data" || probe.status === "data_insufficient")) {
      const wide = await fetchFreshCampaignData(accessToken, metaCampaignId, { asOf: replay?.asOf });
      if (wide) { wide.breakdowns = breakdowns; fresh = wide; }
    }
    // Fill the ledger from this fetch, then crystallize a learning if the campaign
    // has finished producing results. This decouples the learning loop from the
    // cron: every analysis (on-demand OR cron) fills campaign_metrics_daily, and a
    // finished campaign's economics land in product_learnings — no cron needed.
    // Both idempotent; both non-fatal so they can't break the analysis.
    if (!replay) try {
      await persistCampaignLedger({ adminClient, userId, metaCampaignId, fresh });
      // Gate the mid-flight provisional learning on the analyzer's own read, made
      // objective-aware: delivery real for every objective + enough results for a
      // conversion objective (isRecordableLearning). Reuse the probe unless the
      // window was widened, so the gate matches the data the learning reads.
      const gateFacts = fresh === freshInitial ? probe : gatherFacts(fresh, ctx);
      const gateRecordable = isRecordableLearning(gateFacts.significance, gateFacts.objective_profile);
      await maybeCrystallizeLearnings({ adminClient, userId, metaCampaignId, fresh, significant: gateRecordable });
    } catch (err) {
      console.error("[analyzeCampaign] ledger/learning step failed:", err?.message);
    }
    /**
     * Judge the moves the owner already made — the action → outcome loop.
     *
     * ⚠️ THIS ONLY RAN FOR OWNERS PAYING FOR A SCHEDULED AGENT, AND THERE WERE NONE.
     * `runSchedule` was its single caller, so an owner who clicks Analyze themselves never had
     * a move measured: `decision_log.outcome` stayed null for ever. That is not a silent gap —
     * `buildActionLedger` reports a move past its monitoring window as `status: "evaluated"`,
     * and the prompt tells the read "an 'evaluated' move is fair to judge, so close the loop".
     * So the analyst was being asked to grade a move nothing had measured, on every read.
     *
     * It belongs here because THIS is the moment the data exists: `persistCampaignLedger` above
     * just refreshed the daily rows the sweep reads, and `fetchPriorAnalyses` below is what
     * carries the verdicts into the prompt — so a move measured now is judged in the very read
     * that measured it. Cheap (DB only, no Meta, no LLM), idempotent on `measured_at`, and in
     * its own try so Blot's learning can never cost the owner their report.
     */
    if (!replay) try {
      await measureActionOutcomes(adminClient, userId);
    } catch (err) {
      console.warn("[analysis] outcome measurement failed:", err?.message);
    }
  }

  // 4. gatherFacts — the deterministic hierarchical fact sheet.
  let facts = gatherFacts(fresh, ctx);
  if (facts.status === "no_data") {
    return fail(entity, metaCampaignId, "No performance data yet for this campaign.");
  }
  // Every source for the objective failed, so there is no correct way to count this
  // campaign's results. Say that. The alternative — which is what shipped before — is a
  // fluent verdict measured against an event the campaign never bought.
  if (facts.status === "objective_unknown") {
    return fail(entity, metaCampaignId, facts.reason);
  }

  // 4a. Chi-square within-ad-set winner detection, LIVE (not just post-mortem). Grades
  //     which ad wins its set with real significance, so the analyzer leads with the
  //     statistical verdict instead of eyeballing per-ad CPA. Persisted below.
  const adWinnerCohort = cohortFromFresh(fresh);
  const adWinnerSummary = summarizeAdWinners(adWinnerCohort);
  if (adWinnerSummary) facts.ad_winners = adWinnerSummary;

  // 4a-ii. Deterministic scale-readiness gate. The chat scale tool runs this, but the
  //        analyzer's own scale recommendation never did — so a scale call rested
  //        entirely on the LLM honoring the prose rules (1.5x break-even ROAS, 3
  //        consecutive days, learning-exited, frequency below fatigue). Compute the
  //        same gate from the facts and hand the verdict to the model to grade against
  //        (feedback_surface_the_llm — a fact, not a hard block).
  facts.scale_readiness = computeScaleReadiness(facts);

  // 4a-iii. Where the gap between what a result costs and what it was supposed to cost comes
  //         from. Pure arithmetic on the fact sheet plus the plan's own cited bands — it exists
  //         because Blot argues `CPM / 1000 / CTR` in prose and got it wrong in 2 of the 3 reads
  //         that tried (see funnelVsPlan). The cost-per-CLICK half needs no results at all, which
  //         is why it lands on the 8-in-9 campaigns that never reach enough to price one.
  const funnelVsPlan = buildFunnelVsPlan(facts, business.plan, business.planRow?.plan_data?.hypothesis?.expected_bands);
  if (funnelVsPlan) facts.funnel_vs_plan = funnelVsPlan;

  // 4b. Creative context + prior results, in parallel. Creative enrichment (fetch
  //     the full creative + frames, download, downscale) is the slow one; the prior-
  //     results DB read rides alongside it.
  const enrichment = [
    // Synthetic ads have no real Meta creative ids, so skip the image fetch (the read
    // works text-only); prior results need a real product. Prior analyses still apply
    // (they read persisted health rows by id), so the continuity loop is testable.
    synthetic ? Promise.resolve([]) : attachCreativeContext(accessToken, adminClient, userId, facts),
    synthetic ? Promise.resolve(null) : fetchPriorResults(adminClient, userId, entity?.product_id),
    // On replay, continuity is the replay's own earlier reads: the database holds reads
    // written AFTER the day being replayed, and handing those in would leak the future.
    replay ? Promise.resolve(replay.priorAnalyses || null) : fetchPriorAnalyses(adminClient, userId, metaCampaignId),
    /**
     * ⚠️ THE LANDING-PAGE READ USED TO SIT HERE AND HAD TO MOVE OUT OF THIS BLOCK. It now sends the
     * leaking ad's own picture into the page read, and that picture is resolved by
     * attachCreativeContext — the very first entry in this same Promise.all. Left here it would
     * race its own input and silently fall back to a product-record match on every run, which is
     * the exact check the move was made to preserve. It runs just below, once the creatives land.
     */
    // The cards still open on the owner's board — the persistent worklist Blot re-ranks + clears.
    replay ? Promise.resolve({ items: [], byRef: {}, moveKeys: new Set(), ledgerKeys: new Set(), ledgerRows: [] }) : loadOpenWorklist(adminClient, userId, metaCampaignId),
    // This product's curated prior knowledge — the graded read-back, so analysis
    // judges against the product's OWN history, not just generic benchmarks. Null
    // for imported campaigns with no product link or no completed past campaigns.
    synthetic ? Promise.resolve(null) : fetchPriorKnowledgeForProduct({ adminClient, userId, productId: entity?.product_id, objective }),
    // EVERY creative ever built for this campaign — including ads that were paused,
    // deleted, or generated and never pushed. The live fact sheet only knows what Meta
    // still returns, so without this the analyzer's "what should we test next" beat is
    // blind to the angles that already lost: a killed loser simply vanishes and Blot can
    // re-propose it. The pinned chat has read this for a while; the report never did, and
    // a campaign must not have a shallower creative memory depending on which door the
    // owner opened. Grouped by angle downstream so the EXECUTION COUNT is visible — one
    // failed shot is not a dead angle, three are.
    synthetic ? Promise.resolve([]) : fetchCreativeLedger(adminClient, userId, metaCampaignId),
    // Is this campaign measuring anything? Reads the pixel this campaign actually
    // bids against and checks that its event has ever fired. Rides in this batch so
    // the check costs no wall-clock; null when no pixel event is promoted at all.
    synthetic ? Promise.resolve(null) : measureCampaign({ adminClient, userId, accessToken, fresh, reportedResults: facts.campaign?.results || 0, timeZone: fresh?.accountStatus?.timezone || timeZone }),
  ];
  // How fast the destination loads for real people on phones — a leak Meta's numbers
  // cannot see, since a link click is counted the moment someone taps.
  //
  // A stored reading comes back instantly, so on almost every run this costs nothing
  // and the wait below never applies. It only bites for a URL nobody has measured yet
  // — and on a re-check, where waiting IS the point.
  const pageSpeedSlot = synthetic
    ? Promise.resolve(null)
    : destinationUrl
        .then((url) =>
          url ? readSpeed(url, { forceFresh: isRecheck, wait: isRecheck ? RECHECK_WAIT_MS : ROUTINE_WAIT_MS }) : null,
        )
        .catch(() => null);
  const [creativeImages, priorResults, priorAnalyses, openWorklist, priorKnowledge, creativeLedgerRows, measurement, pageSpeed] =
    await Promise.all([...enrichment, pageSpeedSlot]);

  /**
   * The landing pages this campaign is leaking on, read by the SAME engine as the Landing Page
   * panel and the campaign build (auditLandingPage, via pageAuditStore). Stored, so the owner can
   * open the read the report is quoting — and reused, so the read the build paid for an hour ago is
   * not paid for twice.
   *
   * ⚠️ AFTER the enrichment block, not inside it: it consumes `creativeImages` (see the note there).
   * Usually a DB lookup rather than a scrape, so the wall-clock cost of serialising it is small, and
   * on a cold read it is the price of the check being right.
   *
   * Best-effort, like everything else here — a page that cannot be read degrades to a marker the
   * model turns into "go and check this yourself", never into a lost analysis.
   */
  const landingPages = await resolveLandingPageAudits(accessToken, facts, {
    supabase: adminClient,
    userId,
    /**
     * ⚠️ THE RECORD'S SHAPE, TRANSLATED — the page brief reads `selling` / `what_it_is` / `price`,
     * and resolveBusinessContext speaks `name` / `type` / `price_cents`. Handing it the wrong keys
     * would not error; it would silently switch off the price-contradiction check, which is the one
     * finding a page read cannot make from the page alone.
     */
    product: business.product
      ? {
        selling: business.product.name,
        what_it_is: business.product.type || business.product.description,
        price: business.product.price_cents != null ? `$${(business.product.price_cents / 100).toFixed(2)}` : null,
      }
      : null,
    productId: entity?.product_id || null,
    // `business` is deliberately omitted — resolveLandingPageAudits loads the brand profile through
    // pageAuditStore's own loader, so every surface reads the same definition of "whose business".
    objective,
    creativeImages,
    meter: analysisMeter({ adminClient, userId, publicSource, replay }),
  }).catch((err) => {
    console.warn("[analyzeCampaign] landing-page read failed:", err.message);
    return [];
  });
  // ⚠️ ATTACHED TO THE FACTS, NOT USED TO GATE THEM. A campaign whose conversions
  // cannot be believed still gets a full read — its CPM, CTR and creative verdicts
  // never touched conversions. What this stops is a confident profit verdict
  // computed from button clicks.
  if (measurement) facts.measurement = measurement;
  // ⚠️ THE TWO ARRIVE TOGETHER OR THE READ SPLITS IN HALF. Left apart, the model
  // quotes a simulated "5.1 seconds" from one field and the click-to-page drop from
  // another, and the owner gets a lab score to argue with instead of a count of the
  // people it cost them. Same object, no recomputation — one source, two places.
  if (pageSpeed) facts.page_speed = { ...pageSpeed, arrival: facts.funnel?.page_arrival || null };

  // Fold the open worklist into CONTINUITY so the analyzer sees exactly what the owner still has
  // open (by short handle) and can re-rank or clear each — the read that makes the board persist.
  // ⚠️ DRIFT RIDES IN CONTINUITY, NOT IN THE FACT SHEET. The fact sheet is what is
  // true NOW; this is what MOVED, and it is the only input that can explain a cost
  // cliff the numbers alone cannot account for ("cost per result doubled on the 14th"
  // meets "Advantage+ audience was turned off, noticed on the 13th"). Detecting it and
  // filing it in a tab nobody opens was the visible half of this feature, not the
  // useful one.
  const continuityExtras = {
    ...(openWorklist.items.length ? { open_worklist: openWorklist.items } : {}),
    ...(changedOutsideBlot.length ? { changed_outside_blot: changedOutsideBlot } : {}),
    ...(changesOnRecord.length ? { changes_on_record: changesOnRecord } : {}),
  };
  const priorAnalysesForPrompt = Object.keys(continuityExtras).length
    ? { ...(priorAnalyses || {}), ...continuityExtras }
    : priorAnalyses;

  // The money for the ledger comes from the ads the fact sheet already priced (facts.ads
  // is enriched above), so a creative that still runs carries its real spend and result
  // while a killed one keeps its line from the build record.
  const creativeLedger = buildCreativeLedgerBlock(creativeLedgerRows, facts.ads);
  dogfoodLog(
    `[BLOT DOGFOOD] creative ledger fed to analyzer for ${entity?.name || metaCampaignId}: ${creativeLedgerRows?.length || 0} creative(s) built, ${creativeLedger ? `${creativeLedger.length} chars` : "no block (nothing built through Blot)"}`,
  );

  dogfoodLog(
    `[BLOT DOGFOOD] continuity fed to analyzer for ${entity?.name || metaCampaignId}:`,
    JSON.stringify(priorAnalysesForPrompt || { snapshots: [], budget_moves: [] }, null, 2),
  );
  dogfoodLog(
    `[BLOT DOGFOOD] plan fed to analyzer for ${entity?.name || metaCampaignId}:`,
    business.plan ? JSON.stringify(business.plan, null, 2) : "(no plan — imported campaign, judged on its own merits)",
  );

  // Emit the visual context up front (benchmarks, creative thumbnails, trend, funnel)
  // so the streaming UI can render each finding's anchored visual the moment it lands.
  onEvent?.({ type: "context", visuals: buildStreamVisuals(facts, creativeImages), prior_learnings: priorKnowledge || null });

  // 5. reason — the single LLM call. Stream it (findings appear as Blot writes) when
  //    a consumer is listening; otherwise the plain non-streaming path.
  const reasonCtx = {
    campaignName: entity?.name || "this campaign",
    objective,
    businessContextNote: business.note,
    product: business.product,
    plan: business.plan,
    priorResults,
    priorAnalyses: priorAnalysesForPrompt,
    priorKnowledge,
    productName: business.product?.name || "this product",
    creativeImages,
    creativeLedger,
    landingPages,
    timeZone,
    // COGS metering for the analyzer's Opus call (the single highest-cost LLM path).
    // adminClient is the service-role client; debitLLM uses its own admin client, so
    // any truthy supabase here just satisfies the meter guard.
    meter: analysisMeter({ adminClient, userId, publicSource, replay }),
  };
  // Perf timing (dogfood-only, BLOT_DOGFOOD_LOGS=1). The system-prompt prefix is
  // now Anthropic-cached, so a re-analyze within the 5-min window should start
  // writing sooner (cache read at 0.1x). Compare a cold run vs a warm re-run here.
  // Eval re-tests rebuild a morning's inputs and grade against a full read already on
  // disk, so they stop before paying for another one.
  if (replay?.skipReason) return { ok: true, replay: true, facts, reasonCtx };

  // The daily agent checks first. A quiet morning stops here with a short note and no full
  // read; anything else falls through to the full read on this same data, so an escalation
  // never pays for a second Meta fetch. Meta's own alerts (a rejected ad, delivery stopped)
  // are deterministic and still land as cards on a quiet morning.
  let escalatedBecause = null;
  if (morningCheck && !replay) {
    const { data: lastRow } = await adminClient
      .from("campaign_health_scores").select("creative_signal")
      .eq("user_id", userId).eq("campaign_id", metaCampaignId)
      .order("computed_at", { ascending: false }).limit(1).maybeSingle();
    const first = await morningCheckFirst(facts, reasonCtx, { lastAds: lastRow?.creative_signal?.ads || null });
    await recordMorningCheck(adminClient, { userId, metaCampaignId, first });
    if (first.decision === "quiet") {
      await upsertDiagnoses(adminClient, userId, metaCampaignId, toDiagnoses(facts.operational || [], buildPlatformFindings(facts, entity)));
      return {
        ok: true,
        mode: "morning_check",
        campaign_id: metaCampaignId,
        campaign_entity_id: entity?.id || null,
        morning_note: first.check.morning_note,
        composite_health: first.brief.verdict,
        status: facts.status,
      };
    }
    escalatedBecause = first.why;
  }
  const reasonStart = Date.now();
  const result = onEvent
    ? await streamReason(facts, reasonCtx, (partial) => {
        // The verdict is the read's opening paragraph, not a field of its own (see splitRead).
        // Split the PARTIAL the same way coerce() splits the final object, so the streaming
        // report and the saved one show the same shape: while the first paragraph is still
        // being written there is no blank line yet, so it streams as body and hops up into the
        // verdict slot the moment the paragraph closes.
        // ⚠️ streamReason's fallback emits an ALREADY-COERCED analysis through this same
        // callback (once, after the stream dies), and that object is already split — splitting
        // it again would promote its second paragraph to the verdict and drop it from the read.
        // A raw streaming partial has no `headline` key at all, which is exactly the tell.
        const { headline, body } = typeof partial.headline === "string" ? partial : splitRead(partial.body);
        onEvent({ type: "analysis", composite_health: partial.composite_health, headline, body });
      })
    : await reason(facts, reasonCtx);
  dogfoodLog(`[perf] analyzer reason ${Date.now() - reasonStart}ms`);
  const analysis = result.ok ? result.analysis : fallbackAnalysis(facts);

  // Platform findings — things the OWNER must fix on Blot (not on Meta), computed
  // deterministically so they always surface. Right now: "link your product" when
  // a revenue campaign has no margin and we can't confirm profit. Each carries a
  // platform_cta the Report renders as a navigation button, not a Meta action.
  const platform = buildPlatformFindings(facts, entity);

  // A critical operational issue (rejected, delivery stopped) is a hard fact —
  // the verdict is critical no matter what the model returned.
  const operational = facts.operational || [];
  const compositeHealth = operational.some((o) => o.severity === "critical")
    ? "critical"
    : analysis.composite_health || "unknown";

  // 6. guard — pull the paired actions out of the findings (tagged with their finding
  //    index), resolve target refs to real Meta ids, drop unsafe/incoherent ones.
  const actions = guardRecommendations(actionsFromRecommendations(analysis.recommendations), facts, metaCampaignId);

  // Replay stops here, before anything is saved: the eval needs the read, the account
  // must not gain a report it never asked for.
  if (replay) {
    return { ok: result.ok, replay: true, facts, reasonCtx, analysis, compositeHealth, actions, error: result.ok ? null : result.error };
  }

  // 7. Persist (pre-expire stale rows; append a fresh health row). Operational +
  //    platform findings are merged in deterministically so a budget-stopped or
  //    pixel-not-firing alert can never be dropped by the model.
  // One timestamp for this analysis run. It stamps the health row's computed_at AND every move
  // this run produces (signal_data.analysis_at), so a future history view can group a past
  // verdict with the EXACT moves it recommended — including the ones the owner dismissed. The
  // expiry above only flips status to keep the CURRENT worklist fresh; the rows, their
  // dismissed_at, and this analysis_at all survive, so history reads them back by run.
  const runAt = new Date().toISOString();
  await expireStaleOnDemand(adminClient, userId, metaCampaignId);
  await insertHealthScore(adminClient, userId, metaCampaignId, toHealthScore(facts, analysis, compositeHealth, business.plan, landingPages), runAt);
  await upsertDiagnoses(adminClient, userId, metaCampaignId, toDiagnoses(operational, platform));
  // Reconcile the persistent worklist. First apply Blot's re-rank / clear decisions to the cards
  // the owner already had open, then insert only the genuinely-NEW moves + advisories (a card Blot
  // kept is updated in place, never duplicated; one it didn't mention persists untouched — nothing
  // drops by omission). openWorklist.moveKeys/ledgerKeys skip re-inserting what's already open.
  await applyWorklistDecisions(adminClient, userId, analysis.worklist, openWorklist.byRef, runAt);
  if (actions.length || adWinnerCohort) {
    const stampedActions = actions.map((a) => ({ ...a, signalData: { ...a.signalData, analysis_at: runAt } }));
    // Persist the chi-square reads too (one test_evaluations row per ad set) so the
    // winner history survives the run and the learning loop can read it back.
    await upsertLifecycleResults(adminClient, userId, metaCampaignId, { actions: stampedActions, adEvals: adWinnerCohort }, openWorklist.moveKeys);
  }
  // Did the model actually name the PAGE on its page fixes? `page_url` is prompt-driven, and it
  // still matters: findPriorDestinationCheck matches on it to void a stale pre-launch read once
  // the owner marks that page fixed. An unanchored advisory reads fine and silently breaks that.
  const anchored = (analysis.advisories || []).filter((a) => a.page_url);
  if (landingPages.length) {
    dogfoodLog(
      anchored.length
        ? `[BLOT DOGFOOD] LP findings anchored: ${anchored.length}/${(analysis.advisories || []).length} advisories name a page:\n`
          + anchored.map((a) => `  - "${a.title}" → ${a.page_url}`).join("\n")
        : `[BLOT DOGFOOD] LP findings anchored: NONE — ${landingPages.length} page(s) were audited but no advisory set page_url.`
          + " Check the model followed the anchoring instruction.",
    );
  }
  // Each page advisory carries the id of the read it came from, so its card can open that read and
  // the chat behind it argues from the findings rather than from the card's title.
  const advisories = stampPageAudits(analysis.advisories, landingPages);
  await upsertLedgerItems(adminClient, userId, metaCampaignId, advisories, runAt, openWorklist.ledgerKeys);
  /**
   * And the same link for the page cards ALREADY on the board.
   *
   * ⚠️ THE ONE ABOVE ONLY EVER REACHES NEW CARDS. A page fix persists until the owner does it, and a
   * re-emitted advisory is re-ranked in place rather than re-inserted — so the longest-standing page
   * cards, the ones most worth opening a read from, were the only ones that could never get an id.
   */
  for (const patch of pageAuditPatches(openWorklist.ledgerRows, landingPages)) {
    await adminClient.from("analysis_ledger").update({ signal_data: patch.signal_data }).eq("id", patch.id).eq("user_id", userId);
  }

  // 8. Write the evolved living_state back onto the plan (P7). The analyzer read
  //    the prior thread as context; now persist what it decided + what it's
  //    watching for, so the next read builds on it and P8's monitor can watch the
  //    triggers. Best-effort + only when the model actually produced an update on a
  //    real plan row (imported campaigns with no plan are skipped).
  if (result.ok && analysis.plan_update && business.planRow) {
    await persistLivingState({ adminClient, planRow: business.planRow, planUpdate: analysis.plan_update, runAt });
  }

  return {
    ok: true,
    campaign_id: metaCampaignId,
    campaign_entity_id: entity?.id || null,
    // Both `|| null` because the verdict is now LIFTED from the body rather than written as its
    // own field, and splitRead returns "" when the read opens with something it won't promote.
    headline: analysis.headline || null,
    summary: analysis.headline || null,
    composite_health: compositeHealth,
    status: facts.status,
    mode: "full_read",
    escalated_because: escalatedBecause,
  };
}

// Normalize the recommendations into the guard's input shape. The guard validates
// action_type, resolves target_ref → real Meta id, and drops unsafe/incoherent moves;
// the survivors persist to lifecycle_actions and render as the report's Approve cards.
function actionsFromRecommendations(recommendations = []) {
  return (recommendations || []).filter((r) => r?.action_type);
}

// Recent results for THIS product (what actually happened on past campaigns), so the
// LLM can calibrate against the account's own history, not just generic benchmarks.
// Compact + capped; null when there's no prior product or no history.
/**
 * Within-campaign continuity: Blot's own prior reads of THIS campaign + the budget moves
 * the owner has taken since, so each analysis threads forward instead of starting blank.
 * Snapshots come from the append-only health history (always available); budget moves from
 * the linked plan's scaling_history (best-effort — imported campaigns have no plan). The
 * newest health row here is the LAST analysis (the new row is written AFTER reason()).
 */
// A written read carries embedded ```chart / ```creative fences that reference THAT run's data
// and images (absent now), so strip them before threading the read forward, and trim it to keep
// the continuity context lean. Returns null when nothing readable remains.
function stripReadEmbeds(md, max = 2000) {
  if (!md) return null;
  const cleaned = md
    .replace(/```chart[\s\S]*?```/g, "")
    .replace(/```creative[\s\S]*?```/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned ? cleaned.slice(0, max) : null;
}

async function fetchPriorAnalyses(adminClient, userId, metaCampaignId) {
  if (!metaCampaignId) return null;
  const [healthRes, movesRes, dismissedRes, ledgerRes] = await Promise.all([
    adminClient
      .from("campaign_health_scores")
      .select("computed_at, composite_health, break_even_signal")
      .eq("user_id", userId)
      .eq("campaign_id", metaCampaignId)
      .order("computed_at", { ascending: false })
      .limit(4),
    // Moves the owner actually executed. decision_log is the reliable record — it's
    // written on every execute and keyed by the meta campaign id. Pull a wide window so
    // an older action that is STILL under its monitoring window is never dropped just
    // because newer actions exist (the partitioning below decides what to keep).
    adminClient
      .from("decision_log")
      .select("action_type, entity_type, params, executed_at, outcome, post_metrics")
      .eq("user_id", userId)
      .eq("campaign_id", metaCampaignId)
      .not("executed_at", "is", null)
      .order("executed_at", { ascending: false })
      .limit(25),
    // Moves the owner DECLINED (clicked "Not now" on a recommended move). The analysis
    // should not re-pitch a move the owner already passed on without new evidence, so
    // surface these as continuity too.
    adminClient
      .from("lifecycle_actions")
      .select("action_type, entity_type, reasoning, signal_data, created_at")
      .eq("user_id", userId)
      .eq("campaign_id", metaCampaignId)
      .eq("status", "dismissed")
      .order("created_at", { ascending: false })
      .limit(15),
    // Resolved ledger items — what the owner ANSWERED (a close rate, lead quality),
    // FINISHED (a landing-page fix, with a monitor note), or PASSED ON. These thread
    // forward so the analyzer never re-asks an answered question, keeps watching a
    // completed manual task, and respects a declined check.
    adminClient
      .from("analysis_ledger")
      .select("kind, title, status, answer_text, monitor_note, fact_value, fact_unit, fact_key, signal_data, resolved_at, created_at")
      .eq("user_id", userId)
      .eq("campaign_id", metaCampaignId)
      .in("status", ["answered", "completed", "dismissed"])
      .order("resolved_at", { ascending: false, nullsFirst: false })
      .limit(25),
  ]);

  const snapshots = (healthRes.data || []).map((r) => {
    const be = r.break_even_signal || {};
    return {
      at: r.computed_at,
      verdict: r.composite_health || null,
      read: be.headline || null,
      spend_cents: be.spend_cents ?? null,
      cpa_cents: be.cpa_cents ?? null,
      roas: be.roas ?? null,
    };
  });

  // The last couple of runs' FULL written reads — the reasoning + conclusion you reached, not just
  // the verdict — so this reanalysis builds on your prior thinking instead of re-deriving it. Newest
  // first; embeds stripped, body trimmed. The prompt frames these as PAST reads to reaffirm or revise.
  const prior_reads = (healthRes.data || [])
    .slice(0, 2)
    .map((r) => {
      const be = r.break_even_signal || {};
      const written = stripReadEmbeds(be.body);
      return written ? { at: r.computed_at, verdict: r.composite_health || null, headline: be.headline || null, written_read: written } : null;
    })
    .filter(Boolean);

  const actions_taken = buildActionLedger(movesRes.data || [], Date.now());
  const declined_moves = buildDismissedLedger(dismissedRes.data || [], Date.now());
  const { confirmed_facts, completed_tasks, declined_checks } = buildLedgerContinuity(ledgerRes.data || [], Date.now());

  const hasLedger = confirmed_facts.length || completed_tasks.length || declined_checks.length;
  if (!snapshots.length && !actions_taken.length && !declined_moves.length && !hasLedger) return null;
  return {
    snapshots,
    ...(prior_reads.length ? { prior_reads } : {}),
    actions_taken,
    ...(declined_moves.length ? { declined_moves } : {}),
    ...(confirmed_facts.length ? { confirmed_facts } : {}),
    ...(completed_tasks.length ? { completed_tasks } : {}),
    ...(declined_checks.length ? { declined_checks } : {}),
  };
}

/**
 * Recommendations the owner declined ("Not now"). Each carries the move, the entity it
 * targeted, and how long ago it was passed on — enough for the analysis to avoid re-pitching
 * the same move without fresh evidence, while still flagging it if the data has since worsened.
 */
function buildDismissedLedger(rows, nowMs) {
  return rows.map((r) => {
    const sd = r.signal_data || {};
    return {
      move: sd.title || r.action_type,
      action_type: r.action_type,
      entity_type: r.entity_type || null,
      days_since: daysSince(sd.dismissed_at || r.created_at, nowMs),
    };
  });
}

/**
 * Deterministic scale-readiness verdict for the fact sheet. Mirrors the chat scale
 * tool's gate so the analyzer's scale calls are graded against the same rules, not
 * left to prose alone. A fact for the LLM to weigh — the guard still blocks scale-up
 * when profit is unconfirmed (feedback_no_hard_blocks / feedback_surface_the_llm).
 */
function computeScaleReadiness(facts) {
  const econ = facts.economics || {};
  const beRoas = econ.breakeven_roas;
  if (!(beRoas > 0)) {
    return {
      can_scale: false,
      reasons: ["Break-even ROAS is unknown (margin not set), so scale readiness can't be assessed. Confirm unit economics before scaling."],
      warnings: [],
    };
  }
  const required = beRoas * 1.5;
  const series = Array.isArray(facts.daily_series) ? facts.daily_series : [];
  // Trailing consecutive days whose ROAS cleared 1.5x break-even. Count back from the
  // most recent day; a real down day ends the streak, no-delivery (null) days are skipped.
  let consecutiveDaysAbove = 0;
  for (let i = series.length - 1; i >= 0; i--) {
    const r = series[i]?.roas;
    if (r == null) continue;
    if (r >= required) consecutiveDaysAbove++;
    else break;
  }
  const verdict = evaluateScaleReadiness({
    roas: econ.roas,
    breakEvenRoas: beRoas,
    consecutiveDaysAbove,
    learningExited: !(facts.learning_state?.is_learning),
    frequency: facts.campaign?.frequency || 0,
    hasDeliveryIssues: (facts.signals || []).includes("dormant"),
    lastScaledAt: null, // cooldown is enforced at execution (scaleBudget tool); readiness focuses on ROAS/days/learning/frequency
  });
  return { can_scale: verdict.canScale, reasons: verdict.reasons, warnings: verdict.warnings };
}

/**
 * Partition executed moves into what's still under monitoring vs recently evaluated, so the
 * analysis can build on each ("scaled 2 days ago, give it N more" vs "the cut worked"). Keeps
 * EVERY still-monitoring action regardless of how many newer ones exist, plus a few recently
 * evaluated for context. Money as dollar strings (raw cents got misread as dollars).
 *
 * When the daily outcome sweep has measured a move (decision_log.outcome), surface the
 * verdict + CPA delta so the read says "the cut worked: CPA fell 22%", not just "evaluated".
 */
function buildActionLedger(rows, nowMs) {
  const dollars = (c) => (c == null ? null : `$${(c / 100).toFixed(2)}`);
  const out = [];
  let evaluatedKept = 0;
  for (const d of rows) {
    // "Evaluated" must mean the outcome sweep can actually have a verdict — use the SAME
    // readiness window the sweep does (outcomeReadyDays), so the analyst is never told to
    // judge a move whose measured outcome doesn't exist yet. A move that already carries an
    // outcome is evaluated regardless.
    const window = outcomeReadyDays(d.action_type);
    const elapsed = daysSince(d.executed_at, nowMs) ?? 0;
    const monitoring = !d.outcome && elapsed < window;
    if (!monitoring) {
      if (evaluatedKept >= 3) continue; // keep all monitoring, only the latest few evaluated
      evaluatedKept += 1;
    }
    const cpaDelta = d.post_metrics?.cpa_change_pct;
    out.push({
      action: d.action_type,
      entity_type: d.entity_type || null,
      at: d.executed_at,
      days_since: elapsed,
      monitor_window_days: window,
      status: monitoring ? "monitoring" : "evaluated",
      ...(d.outcome ? { outcome: d.outcome } : {}),
      ...(typeof cpaDelta === "number" ? { cpa_change_pct: cpaDelta } : {}),
      ...(["scale", "reduce", "revert"].includes(d.action_type)
        ? {
            from: dollars(d.params?.current_budget_cents ?? d.params?.previous_budget_cents),
            to: dollars(d.params?.new_budget_cents),
            change_pct: d.params?.increase_pct ?? null,
          }
        : {}),
    });
  }
  return out;
}

async function fetchPriorResults(adminClient, userId, productId) {
  if (!productId) return null;
  const { data } = await adminClient
    .from("product_learnings")
    .select("actual_metrics, variance, winning_angles, losing_angles")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(3);
  if (!data?.length) return null;
  return data.map((l) => ({
    cpa_cents: l.actual_metrics?.cpa_cents ?? null,
    roas: l.actual_metrics?.roas ?? null,
    variance: l.variance ?? null,
    winning_angles: l.winning_angles || null,
    losing_angles: l.losing_angles || null,
  }));
}

/**
 * Join each live Meta ad back to the angle/concept it was built to test. When a
 * plan is pushed, `generated_ads.meta_ad_id` stores the Meta ad id and links via
 * `experiment_id` to `creative_experiments` (the angle, hooks, and direction). So
 * Blot can reason about WHY a creative won, not just that it did. Runtime join, no
 * schema change. Returns { [metaAdId]: { angle_id, hypothesis, hooks, generated_image_url } }.
 */
/**
 * Every Meta ad Blot pushed for THIS plan. Drift reads it to notice ads running that are not on it.
 *
 * ⚠️ SCOPED BY PLAN, NOT BY THE LIVE AD IDS. Asking "which of these running ads do we have a row
 * for" cannot tell an imported campaign (Blot built none) from one whose ads the owner deleted and
 * replaced (Blot built all of them, and none survive) — both come back empty, and drift has to
 * stay silent on an empty answer or it accuses every owner who connected an existing account. The
 * plan is what makes the two distinguishable: rows here mean Blot pushed ads for this campaign,
 * whatever is running now.
 *
 * Deliberately a separate, narrower read than `fetchCreativeAngles` below rather than a reuse of
 * it: that one runs late, on the ads the model was given, and returns only rows it FOUND — so it
 * can say what an ad tests but never that an ad is missing. Drift needs the opposite, and needs it
 * before the analysis reasons.
 */
async function fetchKnownAdIds(adminClient, userId, planId) {
  if (!planId || !userId) return null;
  const { data, error } = await adminClient
    .from("generated_ads")
    // The plan link runs through the experiment: generated_ads.experiment_id →
    // creative_experiments.plan_id. `!inner` is what makes the embedded filter a real filter
    // rather than a row with a nulled embed.
    .select("meta_ad_id, creative_experiments!inner(plan_id)")
    .eq("user_id", userId)
    .eq("creative_experiments.plan_id", planId)
    .not("meta_ad_id", "is", null);
  // ⚠️ NULL WHEN THE READ FAILS, not an empty set. Both keep drift silent today, but they mean
  // opposite things — "Blot pushed nothing here" versus "we could not find out" — and a later
  // reader that treats empty as fact would turn a broken query into an accusation.
  if (error || !data?.length) return null;
  return new Set(data.map((r) => r.meta_ad_id).filter(Boolean));
}

async function fetchCreativeAngles(adminClient, userId, metaAdIds) {
  const ids = [...new Set((metaAdIds || []).filter(Boolean))];
  if (!ids.length) return {};
  const { data: gen } = await adminClient
    .from("generated_ads")
    // NOT `angle` — that column exists in a migration but never landed in this database,
    // and PostgREST fails the entire select on an unknown column. Angle rides in metadata.
    .select("meta_ad_id, image_url, experiment_id, metadata")
    .eq("user_id", userId)
    .in("meta_ad_id", ids);
  if (!gen?.length) return {};

  const expIds = [...new Set(gen.map((g) => g.experiment_id).filter(Boolean))];
  let expById = {};
  if (expIds.length) {
    const { data: exps } = await adminClient
      .from("creative_experiments")
      .select("id, angle_id, hooks, creative_direction_notes")
      .in("id", expIds);
    expById = Object.fromEntries((exps || []).map((e) => [e.id, e]));
  }

  const map = {};
  for (const g of gen) {
    if (!g.meta_ad_id) continue;
    const exp = g.experiment_id ? expById[g.experiment_id] : null;
    const hooks = Array.isArray(exp?.hooks) ? exp.hooks.map((h) => h?.text || h).filter(Boolean) : [];
    // Creatives added mid-flight (a chat refresh) have no experiment row — campaign_drafts,
    // which creative_experiments requires, is gone. Their strategy lives on the generated_ads
    // row itself, written at push. Fall back to it so a refresh ad is never a blank in the
    // genome, which is exactly the ad the next analysis most needs to judge.
    const meta = g.metadata || {};
    const ownHooks = meta.hook ? [meta.hook] : [];
    map[g.meta_ad_id] = {
      angle_id: exp?.angle_id || meta.angle || null,
      hypothesis: exp?.creative_direction_notes || hooks[0] || meta.hook || meta.reason || null,
      hooks: (hooks.length ? hooks : ownHooks).slice(0, 3),
      generated_image_url: g.image_url || null,
      ...(meta.source === "creative_refresh" ? { added_as_refresh: true } : {}),
    };
  }
  return map;
}

/**
 * Render the build history into the prompt block, pricing each creative that is STILL
 * running from the fact sheet's own ads (one source for the money, so the ledger and the
 * per-ad table can never quote different numbers for the same ad). Creatives Meta no
 * longer returns keep their line without money, which is the point — an angle that was
 * killed is evidence, and dropping it would read as "never tried".
 *
 * @param {Array} rows - fetchCreativeLedger output
 * @param {Array} ads  - facts.ads (spend in cents, cpa_cents, effectiveStatus)
 * @returns {string|null} the formatted block, or null when nothing was built through Blot
 */
function buildCreativeLedgerBlock(rows, ads = []) {
  if (!rows?.length) return null;
  const liveById = {};
  for (const a of ads || []) {
    if (!a?.id) continue;
    liveById[String(a.id)] = {
      spend_cents: Math.round(a.spend || 0),
      conversions: a.conversions || 0,
      cost_per_result_cents: a.cpa_cents ?? null,
      status: a.effectiveStatus || null,
    };
  }
  return formatCreativeLedger(rows, liveById) || null;
}

// How many image frames we'll resolve for a single carousel, and the global cap on
// images sent to the vision model across all ads (winner's frames are taken first).
const MAX_FRAMES_PER_AD = 4;
const MAX_VISION_ADS = 6;
const MAX_VISION_IMAGES = 8;

// For the handful of ads we actually show the model, fetch the FULL creative (real
// headline/body/cta + every carousel FRAME, not just the first) so Blot judges the
// whole ad, not a postage stamp or a single card it has to guess around. Frame
// resolution is shared with the chat-side view_running_creative tool, so both see the
// same pixels. Best-effort, mutates the ad.
async function enrichCreative(accessToken, ad) {
  const rich = await resolveCreativeFrames(
    accessToken,
    { creativeId: ad.creativeId, accountId: ad.accountId },
    { maxFrames: MAX_FRAMES_PER_AD },
  );
  if (!rich) return;

  ad.headline = ad.headline || rich.headline || rich.title || null;
  if (!ad.body && rich.body) ad.body = rich.body.length > 160 ? rich.body.slice(0, 160) + "..." : rich.body;
  ad.cta = ad.cta || rich.cta || null;

  if (rich.frames.length) {
    ad.frameUrls = rich.frames;
    ad.fullImageUrl = rich.frames[0]; // first frame represents the ad in the persisted signal
  }
}

/**
 * Attach the angle/concept onto each ad in the fact sheet, then pick the creatives
 * worth showing the model as IMAGES — the highest-spend ads (the ones driving the
 * result, winners and the big losers). Each pick is enriched with its full creative
 * (real copy + every carousel frame). We then send the frames to the model within a
 * GLOBAL image budget, winner's frames first, so a carousel can't blow up latency.
 * Returns the image list (one entry per frame); mutates facts.ads with angle + copy.
 */
async function attachCreativeContext(accessToken, adminClient, userId, facts) {
  const ads = facts.ads || [];
  if (!ads.length) return [];
  const angleMap = await fetchCreativeAngles(adminClient, userId, ads.map((a) => a.id));
  for (const ad of ads) {
    const info = ad.id ? angleMap[ad.id] : null;
    if (!info) continue;
    ad.angle_id = info.angle_id;
    ad.hypothesis = info.hypothesis;
    ad.hooks = info.hooks;
    if (info.generated_image_url) ad.generatedImageUrl = info.generated_image_url;
  }
  const picks = ads
    .filter((a) => a.generatedImageUrl || a.imageUrl || a.creativeId)
    .sort((a, b) => (b.spend || 0) - (a.spend || 0))
    .slice(0, MAX_VISION_ADS);
  await Promise.all(picks.map((a) => enrichCreative(accessToken, a)));

  // Plan which frames to send within the global budget — highest-spend ad first,
  // so the winner's full carousel is covered before lower-spend ads get a frame.
  const plan = [];
  let budget = MAX_VISION_IMAGES;
  for (const a of picks) {
    if (budget <= 0) break;
    const urls = (a.frameUrls?.length ? a.frameUrls : [a.generatedImageUrl || a.fullImageUrl || a.imageUrl]).filter(Boolean);
    for (let i = 0; i < urls.length && budget > 0; i++) {
      plan.push({ ad: a, url: urls[i], frame: i + 1, frameCount: urls.length });
      budget--;
    }
  }
  const resolved = await Promise.all(
    plan.map(async (p) => {
      const image = await resolveImageBytes(p.url);
      if (!image) return null;
      return {
        ref: p.ad.ref,
        name: p.ad.name,
        angle_id: p.ad.angle_id || null,
        spend_cents: Math.round(p.ad.spend || 0),
        frame: p.frame,
        frame_count: p.frameCount,
        url: p.url,
        image,
      };
    }),
  );
  return resolved.filter(Boolean);
}

/**
 * Deterministic window-scoped facts — the read behind the Report's window filter.
 * Re-fetches Meta at the requested window and runs the diagnosis ONLY (no LLM, no
 * DB write). Returns facts in the health API's `signals` shape so the UI can swap
 * the numbers while keeping the persisted all-time AI analysis. The canonical
 * report (notifications, approve/execute) is unaffected.
 *
 * @returns {Promise<{ ok, window, status?, signals?, error? }>}
 */
export async function scopeCampaignFacts({ adminClient, userId, accessToken, metaCampaignId, window, campaign = null }) {
  const entity = campaign || (await resolveCampaign(adminClient, userId, metaCampaignId));
  const business = await resolveBusinessContext(adminClient, userId, entity);

  const [fresh, breakdowns] = await Promise.all([
    fetchFreshCampaignData(accessToken, metaCampaignId, { window }),
    fetchCampaignBreakdownRows(accessToken, metaCampaignId, userId, { datePreset: window }),
  ]);
  if (!fresh) return { ok: false, window, error: "Could not reach Meta for this campaign." };
  fresh.breakdowns = breakdowns;

  // Window-independent benchmark — reuse the canonical run's persisted estimate
  // so toggling the window never fires another LLM call.
  const industryBenchmark = await readPersistedBenchmark(adminClient, userId, metaCampaignId);
  const facts = gatherFacts(fresh, { ...business.context, industry_benchmark: industryBenchmark });
  if (facts.status === "no_data") {
    return { ok: false, window, status: "no_data", error: "No performance data in this window." };
  }
  return { ok: true, window, status: facts.status, signals: factsToSignals(facts) };
}

// The data the streaming UI needs to render an insight's anchored visual: the
// benchmark comparison, the per-ad creative thumbnails (grouped by ref — a carousel
// has several frames), and the result trend. Sent once in the `context` event.
function buildStreamVisuals(facts, creativeImages = []) {
  const byRef = {};
  for (const c of creativeImages) {
    if (!c?.ref || !c.url) continue;
    (byRef[c.ref] ||= { ref: c.ref, name: c.name || null, urls: [] }).urls.push(c.url);
  }
  return {
    benchmarks: facts.benchmarks || null,
    creatives: Object.values(byRef),
    trend: facts.result_trend || null,
    funnel: facts.funnel || null,
  };
}

// ── Resolution helpers ──────────────────────────────────────────────

async function resolveCampaign(adminClient, userId, metaCampaignId) {
  const { data } = await adminClient
    .from("campaigns")
    .select("id, name, product_id, meta_campaign_id")
    .eq("user_id", userId)
    .eq("meta_campaign_id", metaCampaignId)
    .maybeSingle();
  return data || null;
}

/**
 * Best-effort business context. Imported campaigns usually have no Blot plan, so
 * margin/AOV/targets are often unknown — we degrade gracefully and tell the
 * synthesis to hedge on profitability rather than guess.
 */
async function resolveBusinessContext(adminClient, userId, entity) {
  // Industry powers the sourced CTR/CVR benchmark even when there's no Blot plan.
  const { data: profile } = await adminClient
    .from("business_profiles")
    .select("industry")
    .eq("user_id", userId)
    .maybeSingle();
  const industry = profile?.industry || null;

  if (!entity?.id) {
    return {
      context: { industry },
      product: null,
      note: PROFIT_UNCONFIRMED_NOTE,
    };
  }
  const { data: plan } = await adminClient
    .from("campaign_plans")
    // ⚠️ `audit_log` IS THE DRIFT LEDGER, not decoration. detectDrift reads the last
    // value Blot recorded for a field out of it; without it every run would report the
    // same Ads Manager change as if it were new.
    .select("id, plan_data, version, audit_log")
    .eq("user_id", userId)
    .eq("campaign_entity_id", entity.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const pd = plan?.plan_data || {};
  const sm = pd.success_metrics || {};
  const commitment = readCommitment(pd);
  const pf = pd.product_focus || {};
  // Plan-snapshot economics (frozen when the campaign was created). v5 stores the CPA bar at the
  // top level and product margin/price under product_focus; v4 kept them in success_metrics /
  // top-level margin_pct. Read v4 first (back-compat), then v5, so both shapes populate the snapshot.
  const pfMarginPct = pf.margin_percent != null ? pf.margin_percent / 100 : null; // percent → 0..1
  const planMarginPct = pd.margin_pct ?? sm.margin_pct ?? pfMarginPct ?? null; // 0..1 fraction
  const planAovCents = pd.aov_cents ?? sm.aov_cents ?? pf.price_cents ?? null;

  // The owner's confirmed tax answer, so the analyzer's break-even matches what
  // Blot said in chat. Without it the analyzer grades a EUR campaign against a
  // ceiling ~19% too generous and calls a losing campaign profitable.
  let confirmedTax = null;
  try {
    const { data: bpRow } = await adminClient
      .from("business_profiles")
      .select("campaign_defaults")
      .eq("user_id", userId)
      .maybeSingle();
    const cd = bpRow?.campaign_defaults;
    confirmedTax = (cd && typeof cd === "object" && cd.market?.tax) || null;
  } catch {}

  const context = {
    margin_pct: null, // set by precedence below
    // The plan's two numbers, from the commitment only. Nothing here derives a bar of its own.
    goal_cost_per_result_cents: commitment?.goal_cost_per_result_cents ?? null,
    goal_roas: commitment?.goal_roas ?? null,
    expected_cost_per_result_cents: commitment?.expected_cost_per_result_cents ?? null,
    aov_cents: null,
    price_cents: pd.price_cents ?? pf.price_cents ?? null,
    tax: confirmedTax,
    industry,
  };

  // Live business economics — the owner's manual brand margin (Brand Kit). Margin is a
  // RATIO, so the brand value applies fine to any product and is often the only margin
  // set; we use it over the stale plan margin, under a product-specific one. We do NOT
  // take the brand AOV here: it's a whole-store average that describes no single
  // campaign (AOV comes from the campaign's own results instead, see computeEconomics).
  // Best-effort; the verdict still works from plan/product if this read fails.
  let econMarginPct = null;
  try {
    const econ = await getBusinessEconomics(adminClient, userId);
    if (econ) econMarginPct = econ.profit_margin_percent > 0 ? econ.profit_margin_percent / 100 : null;
  } catch {}

  // Pull the linked product (when there is one) for TWO purposes:
  //  1. economics — the product-specific margin/AOV/price (most specific signal);
  //  2. CONTEXT — name/type/price/margin fed to the LLM so Blot can SEE what the
  //     campaign is selling and factor it into its read + recommendations.
  let product = null;
  let prodMarginPct = null;
  let prodAovCents = null;
  if (entity.product_id) {
    const { data: p } = await adminClient
      .from("products")
      .select("title, product_type, description, price_cents, aov_cents, margin_percent")
      .eq("user_id", userId)
      .eq("id", entity.product_id)
      .maybeSingle();
    if (p) {
      product = {
        name: p.title || null,
        type: p.product_type || null,
        description: p.description ? p.description.slice(0, 300) : null,
        price_cents: p.price_cents ?? null,
        margin_pct: p.margin_percent != null ? p.margin_percent / 100 : null,
      };
      prodMarginPct = p.margin_percent > 0 ? p.margin_percent / 100 : null;
      prodAovCents = p.aov_cents ?? null;
      context.price_cents = context.price_cents ?? p.price_cents ?? null;
    }
  }

  // Margin precedence: product-specific → live brand margin → plan snapshot (the
  // product/brand reflect the owner's CURRENT margin; the plan is frozen at creation).
  context.margin_pct = prodMarginPct ?? econMarginPct ?? planMarginPct;
  // AOV is only a FALLBACK here — the real per-order value comes from the campaign's
  // own results (computeEconomics). When that's unavailable, prefer the product's AOV,
  // then the plan; never the brand-wide store average.
  context.aov_cents = prodAovCents ?? planAovCents;

  // Durable facts the owner answered (a lead-to-sale close rate, a true average sale value)
  // fold into the economics so a LEAD campaign gets a real cost-per-customer verdict, not just
  // cost per lead. Best-effort; absent facts leave today's behavior unchanged. `factsList` is
  // passed to the LLM so it can cite them in the read.
  let factsList = [];
  // ⚠️ HOISTED OUT OF THE TRY so buildPlanSummary below can read the same answers. `value_levers`
  // used to be computed from plan_data alone, which meant an owner could answer the two questions
  // that price a lead and every later read would still say nobody had. An empty object is the
  // "nothing answered" case and reads identically to today.
  let ownerFacts = {};
  try {
    const { byKey, list } = await loadConfirmedFacts(adminClient, userId, entity?.meta_campaign_id || null);
    factsList = list;
    ownerFacts = byKey;
    if (byKey.lead_close_rate?.value > 0) {
      context.lead_close_rate = byKey.lead_close_rate.value; // 0..1
      context.close_rate_source = "owner_provided";
    }
    /**
     * ⚠️ HOW MANY BILLING PERIODS A CUSTOMER STAYS — the other half of what a lead is worth, and
     * without it the break-even is a customer's FIRST period only. computeEconomics defaults to 1
     * and labels that an assumption; this is the owner's real answer replacing it. A recurring
     * product is where it matters: at a quarter of trials converting, $59/mo at 75% margin breaks
     * even at $11.06 a lead over one month and $66.38 over six.
     */
    if (byKey.retained_periods?.value > 0) context.retained_periods = byKey.retained_periods.value;
    // An owner-stated average sale value is the most accurate per-sale revenue — prefer it.
    if (byKey.avg_sale_value_cents?.value > 0) context.aov_cents = byKey.avg_sale_value_cents.value;
  } catch {}

  // Margin is GROSS (Option B): we have product margin but not shipping, payment
  // fees, or returns — so a profit verdict is gross profit, framed honestly.
  // planRow carries the row id + version so the analyzer can write its evolved
  // living_state back (P7). null when there's no plan (imported, no inferred plan).
  const planRow = plan?.id
    ? { id: plan.id, plan_data: pd, version: plan.version, audit_log: plan.audit_log || [] }
    : null;
  // `ownerFacts` rides along because the plan summary gets REBUILT after budget drift, and a
  // rebuild that forgot the answers would silently un-price the campaign mid-run.
  return { context, product, plan: buildPlanSummary(pd, ownerFacts), ownerFacts, planRow, note: context.margin_pct ? GROSS_MARGIN_NOTE : PROFIT_UNCONFIRMED_NOTE, confirmedFacts: factsList };
}

// Steers the synthesis when we can't confirm profit (paired with the deterministic
// link-product finding). Keep it explicit: report ROAS, withhold a profit verdict,
// never recommend scaling on ROAS alone.
const PROFIT_UNCONFIRMED_NOTE =
  "No product cost or margin is linked, so I can report return on ad spend but cannot confirm real profit after cost of goods. Do not call this campaign profitable or unprofitable, and do not recommend scaling on return on ad spend alone. The link-product step is already surfaced to the owner.";

// Paired with a gross-margin profit verdict (Option B): a margin IS linked, but we
// track only product margin — NOT shipping, payment fees, or returns. So "profit"
// here is gross. Tell Blot to give the verdict but frame it as gross, not net.
const GROSS_MARGIN_NOTE =
  "A profit margin is linked, so you can give a profit verdict — but it is GROSS margin (revenue minus product cost only). It does NOT subtract shipping, payment fees, or returns. So frame a winning campaign as 'profitable on your margin' and add that true net profit depends on those costs; never state a confirmed net-profit number, and judge scaling on the gross break-even.";

/**
 * Sourced industry benchmark for the conversion path — CTR + CVR per industry ×
 * objective via the shared 7-layer dispatcher (cited research at L5-L7; your own
 * platform/learnings data at L1-L4 once it exists). Rates are returned as
 * fractions to match the funnel bands. Best-effort: returns null on any failure
 * so the report still renders (it falls back to account-history "your average").
 */
/**
 * Product-specific CTR/CVR benchmark for the conversion path, via the funnel
 * estimator (LLM, cited, globally cached) — reasons about THIS product (industry
 * + AOV + margin + season), not a generic industry bucket. Returns rates as
 * fractions (mid of the estimator's range). Best-effort: null on decline/failure
 * so the funnel still falls back to "your average". Runs only on the canonical
 * report (Reanalyze), never on the window-scope path.
 */
async function resolveProductBenchmark({ context, campaignDetail, metaObjective, isoDate }) {
  if (!context?.industry) return null;
  const profile = profileForObjective(metaObjective);
  try {
    const est = await funnelEstimator({
      product: {
        industry: context.industry,
        aov_cents: context.aov_cents ?? null,
        margin_pct: context.margin_pct ?? null,
        price_cents: context.price_cents ?? null,
      },
      intent: {
        planned_audience_role: "all",
        planned_optimization_event: OPT_EVENT[profile.key] || null,
        planned_daily_budget_cents: campaignDetail?.dailyBudget ?? null,
        current_iso_date: isoDate,
      },
    });
    if (!est || est.declined) return null;
    const mid = (m) => (m && m.mid > 0 ? m.mid : null);
    const ctrPct = mid(est.ctr_pct);
    const cvrPct = mid(est.cvr_pct);
    const cpmCents = mid(est.cpm_cents);
    if (ctrPct == null && cvrPct == null && cpmCents == null) return null;
    const srcLabel = (m) => {
      const s = m?.sources?.[0];
      return s ? (s.year ? `${s.name} (${s.year})` : s.name) : null;
    };
    const range = (m) => (m && m.mid > 0 ? { low: m.low, mid: m.mid, high: m.high, confidence: m.confidence, source: srcLabel(m) } : null);
    const allSources = [...new Set(
      [est.cpm_cents, est.ctr_pct, est.cvr_pct]
        .flatMap((m) => (m?.sources || []).map((s) => (s.year ? `${s.name} (${s.year})` : s.name)))
        .filter(Boolean),
    )];
    return {
      // Existing contract (fractions) for the funnel CTR/CVR bands.
      ctr: ctrPct != null ? ctrPct / 100 : null,
      cvr: cvrPct != null ? cvrPct / 100 : null,
      confidence: est.ctr_pct?.confidence || est.cvr_pct?.confidence || "moderate",
      source: srcLabel(est.ctr_pct) || srcLabel(est.cvr_pct) || "Benchmark estimate",
      // Full sourced ranges + provenance for the benchmark comparison block. These
      // are LLM-generated industry estimates (the report surfaces that honestly).
      ranges: { cpm_cents: range(est.cpm_cents), ctr_pct: range(est.ctr_pct), cvr_pct: range(est.cvr_pct) },
      ai_generated: true,
      all_sources: allSources,
    };
  } catch {
    return null;
  }
}

/**
 * The benchmark is window-independent (it's the product's expected CTR/CVR), so
 * the window-scope path reuses what the canonical run already persisted instead
 * of firing another LLM estimate. Keeps window toggles instant and LLM-free.
 */
async function readPersistedBenchmark(adminClient, userId, metaCampaignId) {
  const { data } = await adminClient
    .from("campaign_health_scores")
    .select("funnel_signal, break_even_signal")
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaignId)
    .order("computed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const ctrMeta = data.funnel_signal?.band_meta?.ctr;
  const rrb = data.break_even_signal?.result_rate_benchmark;
  const ctr = ctrMeta?.basis === "industry" ? ctrMeta.value : null;
  const cvr = rrb?.value ?? null;
  if (ctr == null && cvr == null) return null;
  return { ctr, cvr, source: ctrMeta?.source || rrb?.source || null, confidence: ctrMeta?.confidence || rrb?.confidence || "moderate" };
}

// ── Platform findings (owner acts on Blot, not on Meta) ─────────────

/**
 * The "your numbers are not measuring anything" card, when that is true.
 *
 * ⚠️ DETERMINISTIC ON PURPOSE. This is the finding the owner MUST see, so it
 * cannot depend on the model choosing to write about it — a model that leads with
 * cost per lead on a campaign whose lead event never fires has buried the only
 * thing that mattered. The read still describes it in prose (the prompt says so);
 * this guarantees the clickable fix exists either way.
 *
 * The CTA opens chat with the question already typed, because "fix your pixel" is
 * not a thing anyone knows how to do — the whole value is Blot walking them
 * through Events Manager for THEIR site.
 */
function measurementFinding(m) {
  if (!m || m.trust === "reliable" || m.trust === "unknown") return null;
  const title =
    m.state === "unmapped"
      ? `I can't tell if your pixel records ${m.event_label}`
      : `Your pixel is not recording ${m.event_label}`;
  return {
    key: `measurement_${m.state}`,
    severity: m.state === "unmapped" ? "warning" : "critical",
    title,
    detail: [m.contradiction, m.detail].filter(Boolean).join(" "),
    platform_cta: {
      type: "ask_blot",
      label: "Fix this with Blot",
      prompt: `My pixel is not recording ${m.event_label} properly, so this campaign's results can't be trusted. Walk me through fixing it step by step.`,
    },
  };
}

/**
 * Deterministic findings the OWNER resolves on the Blot platform. Unlike lifecycle
 * actions (which execute on Meta), these carry a `platform_cta` the Report renders
 * as a navigation button. Guaranteed to surface — the model never sees or drops them.
 *
 * Today: "link your product" whenever no product is linked (any objective — it ties
 * results to what's being sold, and for a revenue campaign it's what unblocks the
 * profit verdict), or "add product cost" when a revenue campaign has a product but
 * no margin so profit can't be confirmed.
 */
function buildPlatformFindings(facts, entity) {
  const out = [];
  const broken = measurementFinding(facts.measurement);
  // First, because it decides how much of the rest of the report is worth acting on.
  if (broken) out.push(broken);
  const econ = facts.economics || {};
  const prof = facts.objective_profile || {};
  const hasProduct = !!entity?.product_id;
  const revenue = !!prof.revenue;
  // Profit is confirmable whenever margin is KNOWN — and margin can come from the Brand Kit or
  // the plan, not only a linked product. A revenue campaign whose margin is known already got a
  // profit verdict in the read, so do NOT contradict it with a "can't confirm profit" card just
  // because no product row is linked. Reserve that framing for when margin is genuinely unknown.
  const profitConfirmed = econ.margin_known === true;

  if (!hasProduct) {
    // No product linked → still prompt to link one (it sharpens the read), but only frame it as
    // "confirm profit" when profit truly can't be confirmed yet (revenue campaign, margin unknown).
    // Otherwise it's the info-level "link for sharper context" nudge.
    out.push(
      revenue && !profitConfirmed
        ? {
            key: "link_product",
            severity: "warning",
            title: "Link your product to confirm profit",
            detail: "I can see return on ad spend, but not real profit until I know your cost of goods.",
            platform_cta: { type: "link_product", label: "Link product" },
          }
        : {
            key: "link_product",
            severity: "info",
            title: "Link your product for sharper analysis",
            detail: "So I can see what you're selling and factor it into the read.",
            platform_cta: { type: "link_product", label: "Link product" },
          },
    );
  } else if (revenue && econ.profitable == null && econ.margin_known === false) {
    // Product linked but its cost/margin is missing → can't confirm profit.
    out.push({
      key: "link_product",
      severity: "warning",
      title: "Add your product cost to confirm profit",
      detail: "The product's cost is missing, so I can't confirm real profit after cost of goods yet.",
      platform_cta: { type: "link_product", label: "Add product cost" },
    });
  }
  return out;
}

// ── Signal builders (shared by persistence + the deterministic scope view) ──

function funnelSignal(diagnosis) {
  const funnel = diagnosis.funnel || {};
  return {
    // Keep the per-stage rate sparkline series for the conversion-path view.
    stages: (funnel.stages || []).map((s) => ({ key: s.key, label: s.label, count: s.count, rate: s.rate, rateKey: s.rateKey || null, series: s.series || [] })),
    cvr: funnel.cvr ?? null,
    bottleneck: funnel.bottleneck || null,
    bands: (diagnosis.benchmark || {}).bands || {},
    // Per-stage benchmark provenance (value/basis/source/confidence) for the UI.
    band_meta: (diagnosis.benchmark || {}).meta || {},
    source: "on_demand_report",
  };
}

function breakEvenSignal(diagnosis) {
  const econ = diagnosis.economics || {};
  const prof = diagnosis.objective_profile || {};
  return {
    // Totals for the report's trust line ("All time · 66 leads · $470 spent").
    spend_cents: econ.spend_cents ?? null,
    results: econ.results ?? null,
    cpa_cents: econ.cpa_cents ?? null,
    roas: econ.roas ?? null,
    breakeven_roas: econ.breakeven_roas ?? null,
    breakeven_cpa_cents: econ.breakeven_cpa_cents ?? null,
    // Non-revenue (lead) break-even cost per result, unlocked by an owner-confirmed close rate.
    break_even_result_cost_cents: econ.break_even_result_cost_cents ?? null,
    close_rate: econ.close_rate ?? null,
    close_rate_source: econ.close_rate_source ?? null,
    revenue_per_order_cents: econ.revenue_per_order_cents ?? null,
    revenue_per_order_source: econ.revenue_per_order_source ?? null,
    profitable: econ.profitable ?? null,
    margin_known: econ.margin_known ?? false,
    // Objective context so the UI labels the right metric (cost per lead vs
    // cost per purchase) and only shows ROAS for revenue objectives.
    revenue: prof.revenue ?? true,
    result_label: prof.result_label || "Result",
    result_rate_label: prof.result_rate_label ?? null,
    cost_label: prof.cost_label || "Cost per result",
    objective_label: prof.label || null,
    // The one-metric trend line (ROAS or cost per result over time).
    result_trend: diagnosis.result_trend || null,
    // Sourced benchmark for the result rate (Lead rate / Buy rate = CVR).
    result_rate_benchmark: diagnosis.result_rate_benchmark || null,
  };
}

function segmentSignal(diagnosis) {
  const adSets = diagnosis.ad_sets || [];
  const totalSpend = adSets.reduce((s, a) => s + (a.spend || 0), 0);
  return {
    ad_sets: adSets.map((a) => ({
      name: a.name,
      roas: a.roas,
      costPerResult: a.costPerResult,
      cpa_cents: a.cpa_cents ?? null,
      profitable: a.profitable ?? null,
      sufficient: a.significance?.sufficient ?? null,
      // Spend share drives the breakdown bar (how much budget each ad set holds).
      spend_pct: totalSpend > 0 ? Math.round(((a.spend || 0) / totalSpend) * 100) : null,
      status: a.effectiveStatus || null,
    })),
  };
}

// Trajectory signal — how the campaign is MOVING. Carries the legacy trend object
// (consumed by overview/detectWins) plus the new time blocks the Report renders:
// `today` (partial-day alert), `snapshots` (today/7d/lifetime), and per-metric trends.
// All additive — existing consumers read their own keys, the UI reads the rest.
function trajectorySignal(diagnosis) {
  return {
    ...(diagnosis.trend || {}),
    today: diagnosis.today || null,
    snapshots: diagnosis.snapshots || null,
    metric_trends: diagnosis.metric_trends || null,
  };
}

function creativeSignal(diagnosis) {
  const ads = diagnosis.ads || [];
  const totalSpend = ads.reduce((s, a) => s + (a.spend || 0), 0);
  return {
    ads: ads.slice(0, 8).map((a) => ({
      name: a.name,
      ref: a.ref ?? null,
      angle_id: a.angle_id ?? null,
      // The creative thumbnail for the report's annotated insights (full image when
      // we enriched it, else the Meta thumbnail).
      image_url: a.fullImageUrl || a.imageUrl || a.generatedImageUrl || null,
      ctr: a.ctr,
      conversions: a.conversions,
      cpa_cents: a.cpa_cents ?? null,
      profitable: a.profitable ?? null,
      sufficient: a.significance?.sufficient ?? null,
      // Spend share drives the breakdown bar (how much budget each ad holds).
      spend_pct: totalSpend > 0 ? Math.round(((a.spend || 0) / totalSpend) * 100) : null,
      status: a.effectiveStatus || null,
    })),
  };
}

/**
 * Deterministic FACTS in the same shape the health API returns under `signals`.
 * Used by the window-scope view (no LLM, no persistence) so a window toggle can
 * re-scope the numbers without regenerating the AI analysis.
 */
export function factsToSignals(facts) {
  return {
    break_even: breakEvenSignal(facts),
    funnel: funnelSignal(facts),
    segment: segmentSignal(facts),
    creative: creativeSignal(facts),
    trajectory: trajectorySignal(facts),
    benchmark: { ...(facts.benchmark || {}), comparison: facts.benchmarks || null },
  };
}

// ── Persistence mappers ─────────────────────────────────────────────

function toHealthScore(facts, analysis, compositeHealth, plan = null, landingPages = []) {
  return {
    compositeHealth: compositeHealth || analysis.composite_health || "unknown",
    funnel: funnelSignal(facts),
    // The verdict + findings ride break_even so they use the existing JSONB column
    // (no schema change). The report renders `findings`; the chat ReportLinkCard +
    // campaign tab read the derived markdown `summary` (kept for those legacy consumers).
    breakEven: {
      ...breakEvenSignal(facts),
      headline: analysis.headline || null,
      // The written read rides break_even_signal (existing JSONB column, no schema
      // change). `body` is the markdown the report renders; `summary` (kept for the chat
      // ReportLinkCard + campaign tab) is the one-line headline. Recommendations are NOT
      // stored here — they live in lifecycle_actions (guarded) and render as cards.
      body: analysis.body || null,
      summary: analysis.headline || null,
      // Non-executable checks ride here (display-only, no Meta execution, so no
      // lifecycle_actions row); the report renders them as no-Approve cards beside
      // the executable moves. No schema change — reuses this JSONB column.
      advisories: analysis.advisories || [],
      // The EXACT fact sheet the analyzer's LLM reasoned from (same shape it saw in the
      // prompt). Persisted so the campaign-pinned chat injects the identical grounding when
      // the owner clicks Next / Ask Blot from a recommendation — no drift between the analysis
      // and the follow-up. Rides break_even_signal (existing JSONB column, no schema change).
      fact_sheet: leanFactsForPrompt(facts),
      // The Blot-built plan summary the analyzer judged actual-vs-plan against (buildPlanSummary
      // output, or null for imported campaigns). Persisted alongside the fact sheet so the pinned
      // chat reasons about the plan from the IDENTICAL object the report used — it cannot drift.
      plan: plan || null,
      // The page reads behind this analysis, so the report can show a line per destination and a
      // button into the full read. Rides break_even_signal like everything else here (existing
      // JSONB column, no schema change). Absent on every report written before this shipped, which
      // is why the report renders nothing rather than an empty section when it is missing.
      landing_pages: toReportLandingPages(landingPages),
    },
    trajectory: trajectorySignal(facts),
    benchmark: { ...(facts.benchmark || {}), comparison: facts.benchmarks || null },
    segment: segmentSignal(facts),
    creative: creativeSignal(facts),
  };
}

function toDiagnoses(operational = [], platform = []) {
  // Operational findings (deterministic, guaranteed) — validity issues that must
  // never be dropped. The read narrates them; they are NOT recommendations.
  const opRows = operational.map((o) => ({
    ruleKey: `ondemand_op_${o.key}`,
    severity: mapFindingSeverity(o.severity),
    title: o.title,
    description: o.detail,
    prescription: null,
    signalData: { source: "on_demand_report", operational: true, key: o.key },
  }));
  // Platform findings — owner acts on Blot. The platform_cta rides signal_data so
  // the Report can render a navigation button (no Meta execution path).
  const platformRows = platform.map((p) => ({
    ruleKey: `ondemand_platform_${p.key}`,
    severity: mapFindingSeverity(p.severity),
    title: p.title,
    description: p.detail,
    prescription: null,
    signalData: { source: "on_demand_report", platform: true, key: p.key, platform_cta: p.platform_cta },
  }));
  return [...opRows, ...platformRows];
}

// diagnosis_results CHECK admits info|watch|warning|critical.
function mapFindingSeverity(s) {
  return ["info", "watch", "warning", "critical"].includes(s) ? s : "info";
}

// campaign_health_scores is append-only (no unique key — upsertRows.upsertHealthScore's
// onConflict is a no-op error against this schema). Insert a fresh evaluation row;
// fetchCampaignHealthData reads newest-first.
async function insertHealthScore(adminClient, userId, campaignId, score, computedAt = new Date().toISOString()) {
  const { error } = await adminClient.from("campaign_health_scores").insert({
    user_id: userId,
    campaign_id: campaignId,
    // `date` is NOT NULL (append-only: one row per user/campaign/day, v5 migration).
    // computedAt is shared with this run's moves (signal_data.analysis_at) so history can join them.
    date: computedAt.slice(0, 10),
    computed_at: computedAt,
    composite_health: score.compositeHealth,
    funnel_signal: score.funnel,
    break_even_signal: score.breakEven,
    trajectory_signal: score.trajectory,
    benchmark_signal: score.benchmark,
    segment_signal: score.segment,
    creative_signal: score.creative,
  });
  // Throw (not swallow): a failed health write means an empty Report tab. Surface
  // it so the tool reports failure instead of a hollow "report ready".
  if (error) throw new Error(`health write failed: ${error.message}`);
}

// Only the DETERMINISTIC findings are wiped each run — operational/platform diagnoses are
// re-detected from scratch every analysis, so the prior run's pending ones are stale. The
// executable moves and ledger items are NOT touched here: they are a persistent worklist,
// reconciled (re-ranked / cleared / added) against the new read, so an open card the owner
// hasn't acted on survives a reanalyze instead of being wiped and possibly re-minted.
async function expireStaleOnDemand(adminClient, userId, metaCampaignId) {
  const nowIso = new Date().toISOString();
  await adminClient
    .from("diagnosis_results")
    .update({ status: "expired", resolved_at: nowIso })
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaignId)
    .eq("status", "pending")
    .like("rule_key", "ondemand_%");
}

// The cards still OPEN on the owner's board — the persistent worklist Blot reconciles each run.
// Returns compact `items` (with short handles the analyzer re-ranks/clears), a `byRef` map to
// resolve a handle back to its row, and the natural keys of open moves/ledger items so the
// upserts skip re-inserting one Blot is keeping. Best-effort: any failure yields an empty board.
async function loadOpenWorklist(adminClient, userId, metaCampaignId) {
  const empty = { items: [], byRef: {}, moveKeys: new Set(), ledgerKeys: new Set(), ledgerRows: [] };
  try {
    const [moves, ledger] = await Promise.all([
      adminClient
        .from("lifecycle_actions")
        // `reasoning`/`detail` are the WHY each card still shows the owner. They are selected so
        // Blot can see whether this read has outdated one and amend it (worklist.revised_why) —
        // it cannot correct a reason it was never shown.
        .select("id, entity_type, entity_id, action_type, priority_rank, signal_data, reasoning, created_at")
        .eq("user_id", userId)
        .eq("campaign_id", metaCampaignId)
        .eq("status", "pending")
        .eq("signal_data->>source", "on_demand_report")
        // ⚠️ An unordered select is not a stable order — Postgres relocates a row when it is
        // updated, and applyWorklistDecisions updates these every run. The `w1/w2/w3` handles are
        // assigned by iteration order, so without this a card silently changes ref between runs:
        // the same board reshuffles, and the ledger of what Blot said about "w2" stops lining up.
        .order("created_at")
        .order("id"),
      adminClient
        .from("analysis_ledger")
        // `signal_data` carries the fact_key the model DECLARED when it wrote the card; the
        // top-level `fact_key` column only fills in once the owner answers. ledgerDedupeKey needs
        // the declared one or a re-emitted question duplicates its own open card.
        .select("id, kind, title, detail, fact_key, signal_data, priority_rank, created_at")
        .eq("user_id", userId)
        .eq("campaign_id", metaCampaignId)
        .eq("status", "open")
        .eq("signal_data->>source", "on_demand_report")
        .order("created_at")
        .order("id"), // stable refs across runs — see the note above
    ]);
    const items = [];
    const byRef = {};
    const moveKeys = new Set();
    const ledgerKeys = new Set();
    let n = 0;
    for (const m of moves.data || []) {
      const ref = `w${++n}`;
      byRef[ref] = { id: m.id, table: "lifecycle_actions" };
      moveKeys.add(lifecycleDedupeKey(m.entity_type, m.entity_id, m.action_type));
      items.push({ ref, type: "move", title: m.signal_data?.title || m.action_type, why: cardWhy(m.reasoning), priority_rank: m.priority_rank ?? null, age_days: daysSince(m.created_at) });
    }
    for (const l of ledger.data || []) {
      const ref = `w${++n}`;
      byRef[ref] = { id: l.id, table: "analysis_ledger" };
      ledgerKeys.add(ledgerDedupeKey(l));
      const type = l.kind === "question" ? "question" : l.kind === "manual_task" ? "task" : "check";
      items.push({ ref, type, title: l.title, why: cardWhy(l.detail), priority_rank: l.priority_rank ?? null, age_days: daysSince(l.created_at) });
    }
    // The raw rows ride along so a page card already on the board can be given this run's read
    // (pageAuditPatches). They are selected anyway — carrying them costs nothing.
    return { items, byRef, moveKeys, ledgerKeys, ledgerRows: ledger.data || [] };
  } catch {
    return empty;
  }
}

// The why a card shows the owner, trimmed for the prompt. Bounded because it is spent on EVERY
// open card every run and its only job is to let Blot notice a reason this read has outdated —
// a sentence or two is enough to recognise a stale claim, and the full text buys nothing.
function cardWhy(text) {
  const s = (text || "").trim();
  if (!s) return null;
  return s.length > 240 ? `${s.slice(0, 240)}…` : s;
}

// The column each table keeps a card's stated REASON in. They disagree by table, so an amendment
// has to route: ledgerUpsert writes `detail` (from an advisory's `why`), lifecycleUpsert writes
// `reasoning`. Writing the wrong one would silently no-op the amendment.
const WHY_COLUMN = { analysis_ledger: "detail", lifecycle_actions: "reasoning" };

// Apply Blot's re-rank / amend / clear decisions (analysis.worklist) to the open cards it was
// shown. A cleared card leaves the active board with a reason (kept as history); a kept card gets
// its new rank, and its stated why rewritten when this read changed it. A card Blot ruled on
// nothing for is left untouched — the board never drops by omission.
async function applyWorklistDecisions(adminClient, userId, worklist = [], byRef = {}, runAt) {
  for (const w of worklist || []) {
    const target = byRef[w?.ref];
    if (!target) continue;
    const update = {};
    if (Number.isFinite(w.priority_rank)) update.priority_rank = w.priority_rank;
    // Amend the why on a card we are KEEPING. Skipped when clearing: a cleared card's reason for
    // leaving is `clear_reason`, and rewriting the why it carried on the way out would edit
    // history rather than correct the board.
    const whyColumn = WHY_COLUMN[target.table];
    if (!w.cleared && whyColumn && typeof w.revised_why === "string" && w.revised_why.trim())
      update[whyColumn] = w.revised_why.trim();
    if (w.cleared) {
      update.status = "cleared";
      update.resolved_at = runAt;
      if (w.clear_reason) update.resolution_reason = w.clear_reason;
    }
    if (!Object.keys(update).length) continue;
    await adminClient.from(target.table).update(update).eq("id", target.id).eq("user_id", userId);
  }
}

// ── Fallbacks ───────────────────────────────────────────────────────

// Used ONLY when the LLM call fails. Be honest that the written read is missing —
// the numbers below are still accurate (deterministic) — instead of faking a
// confident "nothing to do" verdict. Recommendations stay empty (we don't guess).
function fallbackAnalysis(facts) {
  const econ = facts.economics || {};
  let composite = "unknown";
  if (facts.status !== "data_insufficient") {
    const verdict = econ.profitable ?? econ.beats_goal;
    if (verdict === true) composite = "healthy";
    else if (verdict === false) composite = "warning";
  }
  return {
    composite_health: composite,
    headline: "Couldn't finish reading this campaign just now.",
    body: "The numbers below are accurate and up to date, but I hit a snag writing the full read. Tap Reanalyze to try again.",
    recommendations: [],
    advisories: [],
  };
}

function fail(entity, metaCampaignId, message) {
  return {
    ok: false,
    campaign_id: metaCampaignId,
    campaign_entity_id: entity?.id || null,
    error: message,
    status: "error",
  };
}
