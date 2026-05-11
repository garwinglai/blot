"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Image from "next/image";
import { XMarkIcon, CalendarIcon, ChevronDownIcon, InformationCircleIcon } from "@heroicons/react/24/outline";
import { computeRecommendedTotalBudget } from "@/lib/ads/business/computeBudgetImpact";
import { resolveCalibratedMetrics } from "@/lib/ads/business/rollupMetricsFromCampaigns";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { EVENT_NAMES } from "@/playbooks/objectivePlacementPlaybook";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useBrandKit } from "@/hooks";
import { useResolvedBenchmarks, useCalibratedMetrics } from "@/hooks/plan";
import IntakeFooter from "./IntakeFooter";

// Daily-first: slider controls daily rate. Total derives from daily × window.
const MIN_DAILY = 500;     // $5/day
const MAX_DAILY = 100000;  // $1,000/day
const DAILY_STEP = 500;    // $5/day

// Definitions for Meta-jargon terms that appear in the budget step copy.
// Surfaced as click-to-reveal popovers via <HighlightedTerm /> — same
// pattern as PlanBriefView's AudienceGroups. Keep bodies short and plain.
const TERM_DEFINITIONS = {
  "learning phase": {
    title: "Learning phase",
    body: "When Meta starts a campaign, it tests audiences and placements to find the best converters. Once it gets about 50 conversions in 7 days per ad set, it exits learning and stabilizes. Costs usually drop after this.",
  },
  "cpm": {
    title: "Cost per 1,000 views (CPM)",
    body: "What you pay per 1,000 ad views. Driven by Meta's auction — your audience demand, geography, account quality. Mostly portable across campaigns on the same account.",
  },
  "link ctr": {
    title: "Link click-through rate",
    body: "The percent of viewers who click your ad's link. Different from 'CTR (all)' which also counts post likes, reactions, and profile clicks. This is the metric that maps to landing-page traffic.",
  },
  "conversion rate": {
    title: "Conversion rate (CVR)",
    body: "Of the people who click through to your site, how many actually buy or sign up. Driven by your landing page and offer — hardest to predict before you launch.",
  },
};

function HighlightedTerm({ term, children }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const def = TERM_DEFINITIONS[term];

  useEffect(() => {
    if (!open) return;
    function onClick(e) { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); }
    function onKey(e) { if (e.key === "Escape") setOpen(false); }
    window.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-plum/85 underline decoration-plum/30 underline-offset-2 hover:decoration-plum/70 transition-colors"
      >
        {children}
      </button>
      {open && def && (
        <span className="absolute z-50 left-0 top-full mt-1.5 w-72 rounded-lg border border-slate/15 bg-paper shadow-lg shadow-ink/10 p-3 text-left">
          <span className="block text-[12px] font-semibold text-ink mb-1">{def.title}</span>
          <span className="block text-[12px] text-ink/70 leading-relaxed">{def.body}</span>
        </span>
      )}
    </span>
  );
}

const fmt = (cents) => `$${Math.round(cents / 100).toLocaleString()}`;
const fmtPrecise = (cents) => {
  const dollars = cents / 100;
  const rounded = Math.round(dollars * 100) / 100;
  return `$${rounded.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const todayIso = () => {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
};

function daysBetween(startIso, endIso) {
  if (!startIso || !endIso) return null;
  const start = new Date(`${startIso}T00:00:00`);
  const end = new Date(`${endIso}T00:00:00`);
  const diff = Math.floor((end - start) / 86400000) + 1;
  return Math.max(1, diff);
}

function toIsoLocal(d) {
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIsoLocal(d);
}

function addMonths(iso, months) {
  const d = new Date(`${iso}T00:00:00`);
  d.setMonth(d.getMonth() + months);
  return toIsoLocal(d);
}

// Strategic long-window threshold. Past 30 days in a single campaign, Blot
// recommends splitting into a shorter test + scale phase rather than running
// one long flat-paced campaign. Matches the test-then-scale pattern most DTC
// operators use.
const LONG_WINDOW_DAYS = 30;

// Blot's default test window for large budgets. 14 days = 7 days to evaluate
// learning-phase exit + 7 days to verify post-learning CPA stability before
// scaling. Matches Meta's A/B Test tool recommended range (7–14 days) and
// gives Blot's monitoring layer two clean decision points (day 7 and day 14).
const TEST_WINDOW_DAYS = 14;

/**
 * Budget step, daily-first.
 * User sets a daily rate. Total derives from the chosen window, or is absent
 * for Ongoing. Blot's recommendation is a one-sentence suggestion under the
 * slider with an optional math explainer.
 */
export default function BudgetImpactSimulator({
  conversationId,
  product,
  objectiveKey = "OUTCOME_SALES",
  industryCategory,
  extractedBudget,
  onSelect,
  onChatAbout,
  onPrev,
  disabled,
}) {
  // Prefer the live brand kit industry over the prop. intakeData was snapshotted
  // when the intake message was created — if the user saves a new industry in
  // BrandKit panel mid-intake, this re-reads it automatically via SWR.
  const { business: liveBusiness } = useBrandKit();
  const effectiveIndustry = liveBusiness?.industry || industryCategory || null;

  const { openPanel } = useWorkspace();

  // Benchmark availability gates the recommendation. Three cases:
  //   1. Industry set + in Wave 1 → lookup returns data → normal flow.
  //   2. Industry set + Wave 2 (political/gambling/etc.) → null → "no benchmarks yet".
  //   3. Industry missing or unmapped → null → "add your industry".
  const benchmarkAvailable = !!lookupIndustryBenchmarks(effectiveIndustry);
  // Cascade-resolved benchmarks (Layer 1 platform > Layer 2 sourced industry ×
  // objective). Overlays the legacy lookup inside computeRecommendedTotalBudget
  // so the budget recommendation reflects platform learning when available.
  //
  // Pass aovCents + dailyBudgetCents so the cascade can match the AOV bracket
  // ($0-25 / $25-75 / $75-200 / $200+) and budget bracket the server uses on
  // submission. Without these, intake fell back to industry-average metrics
  // that smoothed across all price points — diverging from plan-gen output.
  // Same dimension shape as resolveBenchmarks() in bulkIntakeController:256.
  const { benchmarks: resolvedBench, isLoading: benchmarksLoading } = useResolvedBenchmarks({
    objective: objectiveKey,
    aovCents: product?.priceCents || product?.price_cents || null,
    dailyBudgetCents: extractedBudget?.dailyCents || null,
  });

  // Account-level calibration from auto-pulled past Meta campaigns. Pre-warmed
  // by IntakeQuestionBlock on mount; this hook hits the same SWR cache key.
  // When present, we run resolveCalibratedMetrics client-side using
  // resolvedBench as the industry baseline — so the simulator's CPA matches
  // what plan-gen will compute server-side. Without this overlay, the
  // simulator was always showing industry-only numbers while plan-gen used
  // blended past+industry, producing a confusing "$180 here, $259 in plan"
  // jump after intake submission.
  const {
    calibratedMetrics,
    campaignCount: pastCampaignCount,
    matchedCount: pastMatchedCount,
    isLoading: calibrationLoading,
  } = useCalibratedMetrics({
    conversationId,
    objective: objectiveKey,
  });

  // Toggle: when off, the simulator pretends past-campaign data isn't there
  // and falls back to industry-only math. Same code path as a user with no
  // Meta integration. Useful when the user wants a clean industry baseline
  // (e.g. trying a different audience / creative direction than past).
  //
  // Persisted via extractedBudget.usePastData on the answer payload so the
  // user's choice survives forward/back navigation through intake steps.
  // Defaults to true on first visit (no persisted answer yet).
  const [usePastData, setUsePastData] = useState(
    extractedBudget?.usePastData ?? true,
  );
  const hasPastData = !!calibratedMetrics;
  const effectiveCalibratedMetrics = usePastData ? calibratedMetrics : null;

  // Blend past CPM + CTR into resolvedBench. CVR always stays industry —
  // product/landing-page-specific, not a reliable account-wide signal.
  // When effectiveCalibratedMetrics is null (no Meta, no past, fetch failed,
  // OR user toggled the past-data switch off) we fall through to industry-only.
  const blendedBench = useMemo(() => {
    if (!resolvedBench) return null;
    if (!effectiveCalibratedMetrics) return resolvedBench;
    const blended = resolveCalibratedMetrics({
      planCalibrated: effectiveCalibratedMetrics,
      industryMetrics: {
        cpmCents: resolvedBench.cpmCents,
        ctrPct: resolvedBench.ctrPct,
        cvrPct: resolvedBench.cvrPct,
      },
      currentObjective: objectiveKey,
    });
    return {
      ...resolvedBench,
      cpmCents: blended.cpmCents ?? resolvedBench.cpmCents,
      ctrPct: blended.ctrPct ?? resolvedBench.ctrPct,
      cvrPct: blended.cvrPct ?? resolvedBench.cvrPct,
      _blendSource: blended.source,
      _blendPastWeight: blended.pastWeight,
      _blendCpmPastWeight: blended.cpmPastWeight,
      _blendCtrPastWeight: blended.ctrPastWeight,
    };
  }, [resolvedBench, effectiveCalibratedMetrics, objectiveKey]);

  // Calibration detail for the BlotContextBlock "Show logic" expansion. Lets
  // the user see exactly how Blot arrived at the CPA — which campaigns
  // contributed, the past vs industry split, and the final blended numbers.
  const calibrationDetail = useMemo(() => {
    // Render the breakdown whenever past data EXISTS — even if the user has
    // toggled it off via the "Use past campaign data" switch. When off, we
    // suppress the "Your past" column values (set to null → renders as "—")
    // but keep Industry and Blot-used columns intact so the user can still
    // see the industry numbers Blot is falling back to. This also reads from
    // the raw `calibratedMetrics` (not `effectiveCalibratedMetrics`) so the
    // toggle doesn't hide the breakdown entirely.
    if (!calibratedMetrics) return null;
    const fromMatched = pastMatchedCount > 0;
    const cross = calibratedMetrics.cross_objective || null;
    const rawPastCpm = fromMatched
      ? calibratedMetrics.meta_cpm_cents
      : cross?.cpm_cents_raw ?? cross?.cpm_cents ?? null;
    const rawPastCtr = fromMatched
      ? calibratedMetrics.meta_ctr_pct
      : cross?.ctr_pct_raw ?? cross?.ctr_pct ?? null;
    return {
      pastCampaignCount,
      pastMatchedCount,
      fromMatched,
      // Suppress past values in the UI when toggle is off — caller renders "—".
      rawPastCpmCents: usePastData ? rawPastCpm : null,
      rawPastCtrPct: usePastData ? rawPastCtr : null,
      crossObjCpmCorrected: !!cross?.cpm_corrected,
      crossObjCtrDampened: !!cross?.ctr_dampened,
      industryCpmCents: resolvedBench?.cpmCents ?? null,
      industryCtrPct: resolvedBench?.ctrPct ?? null,
      industryCvrPct: resolvedBench?.cvrPct ?? null,
      // blendedBench reflects the toggle: when off, blended values equal
      // industry values (since calibration didn't apply). Keep them rendered
      // in the "Blot used" column so the table is informative both ways.
      blendedCpmCents: blendedBench?.cpmCents ?? resolvedBench?.cpmCents ?? null,
      blendedCtrPct: blendedBench?.ctrPct ?? resolvedBench?.ctrPct ?? null,
      pastWeight: blendedBench?._blendPastWeight ?? 0,
      cpmPastWeight: blendedBench?._blendCpmPastWeight ?? 0,
      ctrPastWeight: blendedBench?._blendCtrPastWeight ?? 0,
      blendSource: blendedBench?._blendSource ?? "industry_benchmark",
      usePastData,
    };
  }, [calibratedMetrics, blendedBench, resolvedBench, pastCampaignCount, pastMatchedCount, usePastData]);

  // ─── Confidence + uncertainty range ──────────────────────────────────────
  // Per-metric confidence labels driven by sourcing. Each metric has its own
  // confidence based on how it was derived:
  //   - CPM: high if past data dominates the blend, low if industry-only.
  //   - CTR: same shape, but never "high" when cross-objective dampening
  //          applied (we lose signal across objective transfer).
  //   - CVR: always "low" today — never blended from past, always industry.
  //          When Blot wires Shopify CVR (future), this can become "moderate".
  // Overall confidence reflects how much of the projection is anchored to the
  // user's account data — driven by CPM + CTR (the two metrics that actually
  // get blended). CVR is excluded from this aggregate because it's a structural
  // constant (always low until Shopify CVR lands), so including it would peg
  // the overall to "low" regardless of how good the user's calibration is and
  // make the "use past campaign data" toggle invisible. The CVR footnote
  // stays in the description copy so users still see that caveat.
  const confidence = useMemo(() => {
    const cpmW = calibrationDetail?.cpmPastWeight ?? 0;
    const ctrW = calibrationDetail?.ctrPastWeight ?? 0;
    const fromCrossObj = calibrationDetail && !calibrationDetail.fromMatched;

    const cpmLevel = cpmW >= 0.5 ? "high" : cpmW >= 0.2 ? "moderate" : "low";
    // CTR caps at "moderate" when cross-obj dampening is in play (Lead-Gen →
    // Sales transfer is a real domain shift, even with high sample size).
    let ctrLevel;
    if (ctrW >= 0.5 && !fromCrossObj) ctrLevel = "high";
    else if (ctrW >= 0.2) ctrLevel = "moderate";
    else ctrLevel = "low";
    // CVR is industry-only until we have account-side conversion data.
    const cvrLevel = "low";

    // Overall:
    //   - both CPM + CTR high  → high (account drives most of the projection)
    //   - either at least moderate → moderate (partial calibration)
    //   - both low → low (industry-only)
    let overall;
    if (cpmLevel === "high" && ctrLevel === "high") {
      overall = "high";
    } else if (cpmLevel !== "low" || ctrLevel !== "low") {
      overall = "moderate";
    } else {
      overall = "low";
    }

    return {
      cpm: cpmLevel,
      ctr: ctrLevel,
      cvr: cvrLevel,
      overall,
    };
  }, [calibrationDetail]);

  const industryMeta = getIndustryByLabel(effectiveIndustry);
  const isWave2Regulated = !!industryMeta && industryMeta.benchmarksKey == null;
  const canRecommend = benchmarkAvailable;
  const unknownReason = !canRecommend
    ? (effectiveIndustry && isWave2Regulated ? "wave2_no_benchmarks" : "industry_unknown")
    : null;

  const productArgs = useMemo(() => ({
    marginPercent: product?.marginPercent || product?.margin_percent || null,
    priceCents: product?.priceCents || product?.price_cents || null,
  }), [product]);

  const userRate = extractedBudget?._userRate;
  const period = extractedBudget?._rawPeriod;
  const isTotalBudget = (period === "lifetime" || period === "total" || period === "ambiguous") && extractedBudget?._rawAmount;

  // Seed daily + dates from a single derivation so a chat-extracted rate/total
  // auto-configures both the slider and the schedule. Priority:
  //   1. Previously-confirmed answer (user navigated back) → restore exactly
  //   2. User stated a daily rate → that daily, ongoing
  //   3. User stated a weekly rate → daily = weekly/7, 7-day window
  //   4. User stated a monthly rate → daily = monthly/30, calendar-aware 1-month
  //   5. User stated a total → daily = Blot's recommended, window = total/daily
  //   6. No context → Blot's recommended daily, ongoing
  const initialBudgetState = (() => {
    const clamp = (c) => Math.min(Math.max(c, MIN_DAILY), MAX_DAILY);
    const today = todayIso();
    const rec = computeRecommendedTotalBudget({
      objectiveKey, ...productArgs, industryCategory: effectiveIndustry,
      resolvedBenchmarks: blendedBench,
    });
    // When recommendation isn't available, seed at MIN_DAILY (no opinion).
    // The empty-state checklist below tells the user what's missing — we don't
    // bluff a $10/day "starting point" that looks like a recommendation.
    const blotDaily = canRecommend ? clamp(Math.ceil(rec.totalBudgetCents / 7)) : MIN_DAILY;

    if (extractedBudget?.dailyCents) {
      return {
        daily: clamp(extractedBudget.dailyCents),
        start: extractedBudget?.startDate || today,
        end: extractedBudget?.endDate || "",
      };
    }
    if (userRate?.period === "daily") {
      return { daily: clamp(userRate.amountCents), start: today, end: "" };
    }
    if (userRate?.period === "weekly") {
      return {
        daily: clamp(Math.round(userRate.amountCents / 7)),
        start: today,
        end: addDays(today, 6),
      };
    }
    if (userRate?.period === "monthly") {
      return {
        daily: clamp(Math.round(userRate.amountCents / 30)),
        start: today,
        end: addMonths(today, 1),
      };
    }
    if (isTotalBudget) {
      const total = extractedBudget.totalBudgetCents || extractedBudget._rawAmount;
      const rawWindow = Math.max(1, Math.ceil(total / blotDaily));
      // Large-total default: cap at TEST_WINDOW_DAYS (14) instead of
      // stretching across the full runway. One flat-paced 200+ day campaign
      // is the wrong shape — test for 14 days at Blot's daily, keep the rest
      // in reserve for scale campaigns after the test exits learning.
      const plannedWindow = rawWindow > LONG_WINDOW_DAYS ? TEST_WINDOW_DAYS : rawWindow;
      return {
        daily: blotDaily,
        start: today,
        end: addDays(today, plannedWindow - 1),
      };
    }
    return { daily: blotDaily, start: today, end: "" };
  })();

  // Defer seeding the slider until SWR has resolved. Without this, first
  // render computes the recommendation against null benchmarks → falls back
  // to industry-only Tech & SaaS numbers (low CTR/CVR → high CPA) → daily
  // exceeds MAX_DAILY → clamps to $1,000. Then SWR resolves, the calibrated
  // overlay kicks in, and the slider blinks down to the real recommendation.
  // Solution: hold off seeding until benchmarks + calibration have settled
  // (or are confirmed unavailable). Render a quiet loading skeleton until
  // then. User-voiced budgets bypass this — we have an answer immediately.
  const seedReady = !benchmarksLoading && !calibrationLoading;
  const userHasBudget = !!(extractedBudget?.dailyCents || userRate || isTotalBudget);

  const [dailyCents, setDailyCents] = useState(null);
  const [startDate, setStartDate] = useState(initialBudgetState.start);
  const [endDate, setEndDate] = useState(userHasBudget ? initialBudgetState.end : "");
  const endHiddenRef = useRef(null);

  // Did the user voice a budget in chat (or restore a confirmed answer)?
  // If yes, the slider stays at their stated value. If no, the slider mirrors
  // Blot's live recommendation until the user touches it. Without this, the
  // slider locks to whatever recommendation existed on first render — but
  // useResolvedBenchmarks resolves async via SWR, so the marker shifts to
  // the cascade-resolved value while the slider stays on the seed value.
  const userVoicedBudget = !!(extractedBudget?.dailyCents || userRate || isTotalBudget);
  const userTouchedSliderRef = useRef(false);

  const openEndPicker = () => {
    const el = endHiddenRef.current;
    if (!el) return;
    try { el.showPicker(); } catch { el.focus(); el.click(); }
  };

  const windowDays = useMemo(() => daysBetween(startDate, endDate), [startDate, endDate]);
  const isOngoing = !endDate;
  const derivedTotalCents = windowDays ? dailyCents * windowDays : null;

  const [editing, setEditing] = useState(false);
  const [editValue, setEditValue] = useState("");
  const inputRef = useRef(null);

  const startEditing = useCallback(() => {
    if (disabled) return;
    setEditValue(String(Math.round(dailyCents / 100)));
    setEditing(true);
  }, [dailyCents, disabled]);

  const commitEdit = useCallback(() => {
    const parsed = parseInt(editValue, 10);
    if (parsed && parsed >= 5) {
      userTouchedSliderRef.current = true;
      setDailyCents(Math.min(Math.max(parsed * 100, MIN_DAILY), MAX_DAILY));
    }
    setEditing(false);
  }, [editValue]);

  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  const blotRecommendation = useMemo(() => computeRecommendedTotalBudget({
    objectiveKey, ...productArgs, industryCategory: effectiveIndustry,
    resolvedBenchmarks: blendedBench,
  }), [objectiveKey, productArgs, effectiveIndustry, blendedBench]);

  // Funnel-derivation hint for the "Cost per sale" row in the receipt math.
  // Shows exactly how the CPA was derived from the values in the breakdown
  // table — e.g. "$38.93 ÷ (1.51% × 2.40% × 1,000 views)". Sales-only since
  // other objectives use direct cost benchmarks (CPL/CPC) without a funnel.
  const cpaDerivationHint = useMemo(() => {
    if (objectiveKey !== "OUTCOME_SALES") return null;
    const cpm = blendedBench?.cpmCents;
    const ctr = blendedBench?.ctrPct;
    const cvr = blendedBench?.cvrPct;
    if (cpm == null || ctr == null || cvr == null) return null;
    return `${fmtPrecise(cpm)} ÷ (${ctr.toFixed(2)}% × ${cvr.toFixed(2)}% × 1,000 views)`;
  }, [objectiveKey, blendedBench]);

  // Round the recommended daily UP to the next slider step ($5).
  //
  // Why both ceils:
  //   1. ceil(total / 7) — daily that hits 50 events at the funnel CPA
  //   2. ceil(... / DAILY_STEP) × DAILY_STEP — round to a slider tick
  //
  // Without (2), the recommendation can land between ticks (e.g. $178.08).
  // The user would see "$178/day", type 178 into the slider, and the
  // projection (`Math.floor(daily × 7 / cpa)`) would return 49, not 50,
  // because we lost the fractional cent. Rounding up to the next tick
  // guarantees the recommendation always clears the 50-event bar.
  const recommendedDailyCents = useMemo(() => {
    const raw = Math.ceil(blotRecommendation.totalBudgetCents / 7);
    return Math.ceil(raw / DAILY_STEP) * DAILY_STEP;
  }, [blotRecommendation.totalBudgetCents]);

  // Sync the slider to the live recommendation. Two responsibilities:
  //   1. First-time seed once SWR has settled (avoids the $1000-then-blink
  //      bug when initial render computes against null benchmarks).
  //   2. Ongoing sync while the user hasn't voiced a budget and hasn't
  //      touched the slider — keeps the slider lined up with whatever
  //      Blot's recommendation evolves to mid-session.
  useEffect(() => {
    if (userTouchedSliderRef.current) return;

    // User-voiced budgets seed immediately from initialBudgetState (no need
    // to wait for benchmarks — we already have an answer from chat extraction).
    if (userHasBudget) {
      if (dailyCents == null) setDailyCents(initialBudgetState.daily);
      return;
    }

    // For Blot-recommended budgets, wait for SWR to resolve so we don't
    // briefly show the high-CPA fallback before calibration lands.
    if (!seedReady) return;
    const clamped = Math.min(Math.max(recommendedDailyCents, MIN_DAILY), MAX_DAILY);
    setDailyCents(clamped);
  }, [recommendedDailyCents, userHasBudget, seedReady, initialBudgetState.daily, dailyCents]);

  const cpaCents = blotRecommendation.costPerEventCents;
  const projectedWeeklyEvents = cpaCents > 0 ? Math.floor((dailyCents * 7) / cpaCents) : 0;
  const hitsLearning = projectedWeeklyEvents >= 50;
  const shortWindow = windowDays != null && windowDays < 7;
  const longWindow = windowDays != null && windowDays > LONG_WINDOW_DAYS;

  // Reserve tracking: whenever the user stated a total budget, Blot tracks
  // how much of it is committed to the current campaign vs held in reserve
  // for follow-up scale campaigns. Live — recomputes on every slider/date
  // change so the user can always see remaining headroom. Persisted to
  // plan_data.budget_pool so downstream scale flows can draw from the pool.
  const statedTotalCents = isTotalBudget
    ? (extractedBudget.totalBudgetCents || extractedBudget._rawAmount || 0)
    : 0;
  const currentCampaignCents = windowDays != null ? dailyCents * windowDays : 0;
  const reserveCents = Math.max(0, statedTotalCents - currentCampaignCents);
  // Show reserve line whenever the user stated a total AND any reserve exists
  // — this is accounting, not strategic advice, so it surfaces any time it's
  // a live fact. Separate from the adaptive headline which handles strategy.
  const hasReserve = statedTotalCents > 0 && reserveCents > 0;
  const eventName = EVENT_NAMES[objectiveKey] || "events";
  const singular = eventName.replace(/s$/, "");
  const isAtRecommendation = dailyCents === Math.min(Math.max(recommendedDailyCents, MIN_DAILY), MAX_DAILY);

  const [showMath, setShowMath] = useState(false);

  const applyRecommendation = useCallback(() => {
    userTouchedSliderRef.current = true;
    setDailyCents(Math.min(Math.max(recommendedDailyCents, MIN_DAILY), MAX_DAILY));
  }, [recommendedDailyCents]);

  const handleConfirm = useCallback(() => {
    const finiteWindow = !!endDate && windowDays != null;
    const totalForFiniteWindow = finiteWindow ? dailyCents * windowDays : null;
    onSelect?.({
      dailyCents,
      totalBudgetCents: totalForFiniteWindow,
      durationDays: finiteWindow ? windowDays : null,
      budgetType: finiteWindow ? "lifetime" : "daily",
      startDate,
      endDate: endDate || null,
      label: finiteWindow
        ? `${fmt(dailyCents)}/day for ${windowDays} days`
        : `${fmt(dailyCents)}/day ongoing`,
      // Budget pool — persists the user's originally stated total and the
      // current reserve so downstream plan / scale flows can draw from it.
      // Null when the user didn't state a total in chat (no pool to track).
      budgetPool: statedTotalCents > 0 ? {
        statedTotalCents,
        committedCents: currentCampaignCents,
        reserveCents,
      } : null,
      // UI-only — preserves the "Use past campaign data" toggle state across
      // forward/back navigation so the user's choice doesn't reset when they
      // re-visit the budget step. Plan generation does NOT consume this yet
      // (intentional — wiring to controller is a separate decision).
      usePastData,
    });
  }, [dailyCents, windowDays, startDate, endDate, onSelect, statedTotalCents, currentCampaignCents, reserveCents, usePastData]);

  const derivedSubline = derivedSublineText({ dailyCents, derivedTotalCents, windowDays, isOngoing });

  return (
    <div className="space-y-5">
      {/* Daily slider with recommendation marker. The derived subline renders
          inline to the right of the amount so appearing/disappearing it
          doesn't shift the whole intake block vertically.

          When SWR hasn't settled yet AND the user didn't voice a budget,
          render a quiet skeleton instead — prevents the "$1,000 → $XXX
          blink" caused by computing a recommendation against null
          benchmarks on first render. */}
      {dailyCents == null ? (
        <div className="space-y-2" aria-hidden="true">
          <div className="h-7 w-32 bg-slate/10 rounded animate-pulse" />
          <div className="h-1.5 bg-slate/10 rounded-full animate-pulse" />
          <div className="flex justify-between text-[11px] text-slate/30">
            <span>{fmt(MIN_DAILY)}/day</span>
            <span>{fmt(MAX_DAILY)}/day</span>
          </div>
        </div>
      ) : (
      <div className="space-y-2">
        <div className="flex items-baseline gap-x-3 gap-y-0.5 flex-wrap">
          {editing ? (
            <div className="flex items-baseline gap-0.5">
              <span className="text-[22px] font-semibold text-ink">$</span>
              <input ref={inputRef} type="number" min={5} max={1000} value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                onBlur={commitEdit}
                onKeyDown={(e) => { if (e.key === "Enter") commitEdit(); if (e.key === "Escape") setEditing(false); }}
                className="w-24 text-[22px] font-semibold text-ink bg-transparent border-b-2 border-plum/60 outline-none
                  [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
              <span className="text-[13px] font-normal text-slate ml-1">/day</span>
            </div>
          ) : (
            <button type="button" onClick={startEditing} disabled={disabled}
              className="group flex items-baseline gap-1 text-[22px] font-semibold text-ink cursor-text">
              <span className="underline decoration-slate/20 group-hover:decoration-slate/50 decoration-1 underline-offset-4 transition-colors">
                {fmt(dailyCents)}
              </span>
              <span className="text-[13px] font-normal text-slate ml-1">/day</span>
            </button>
          )}
          {derivedSubline && (
            <span className="text-[12px] text-ink/55 tabular-nums">{derivedSubline}</span>
          )}
        </div>
        <div className="relative">
          <input
            type="range" min={MIN_DAILY} max={MAX_DAILY} step={DAILY_STEP} value={dailyCents}
            onChange={(e) => { userTouchedSliderRef.current = true; setDailyCents(Number(e.target.value)); }} disabled={disabled}
            className="w-full h-1.5 bg-slate/15 rounded-full appearance-none cursor-pointer
              [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:h-5
              [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-plum [&::-webkit-slider-thumb]:cursor-pointer
              [&::-webkit-slider-thumb]:shadow-sm" />
          {/* Blot's recommended position — small tick aligned to where the
              slider thumb's center lands at that value. The browser positions
              the thumb so its center moves from thumbWidth/2 to
              (trackWidth - thumbWidth/2), so we calc against the 20px thumb
              width (w-5) instead of a naive percent-from-left. Hidden when
              Blot can't recommend (no benchmarks + no past data) — no point
              marking a position we didn't compute. */}
          {canRecommend && recommendedDailyCents >= MIN_DAILY && recommendedDailyCents <= MAX_DAILY && (() => {
            const pct = (recommendedDailyCents - MIN_DAILY) / (MAX_DAILY - MIN_DAILY);
            return (
              <div
                className="absolute w-1 h-3 bg-plum/50 rounded-full pointer-events-none"
                style={{
                  top: "50%",
                  left: `calc(10px + ${pct} * (100% - 20px))`,
                  transform: "translate(-50%, -50%)",
                }}
                aria-hidden="true"
              />
            );
          })()}
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate/50">
          <span>{fmt(MIN_DAILY)}/day</span>
          <span>{fmt(MAX_DAILY)}/day</span>
        </div>
      </div>
      )}

      {/* Schedule — sits below the slider so the user picks an amount first,
          then dials in the window. Most users have a daily-budget mental model
          ("I'll spend $X/day"); the dates are the framing question after that. */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[12px] font-medium text-ink/80 mb-1 block">Start</label>
            <input
              type="date"
              value={startDate}
              min={todayIso()}
              onChange={(e) => setStartDate(e.target.value)}
              disabled={disabled}
              className="w-full px-3 py-2 rounded-lg border border-slate/20 bg-paper text-[13px] text-ink hover:border-slate/40 focus:border-plum/40 outline-none transition-colors cursor-pointer"
            />
          </div>
          <div>
            <label className="text-[12px] font-medium text-ink/80 mb-1 block">End</label>
            {endDate ? (
              <div className="relative">
                <input
                  type="date"
                  value={endDate}
                  min={startDate || todayIso()}
                  onChange={(e) => setEndDate(e.target.value)}
                  disabled={disabled}
                  className="w-full px-3 py-2 pr-7 rounded-lg border border-slate/20 bg-paper text-[13px] text-ink hover:border-slate/40 focus:border-plum/40 outline-none transition-colors cursor-pointer"
                />
                <button
                  type="button"
                  onClick={() => setEndDate("")}
                  aria-label="Reset to ongoing"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate/10 transition-colors"
                >
                  <XMarkIcon className="w-3.5 h-3.5 text-slate/50" />
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={openEndPicker}
                  disabled={disabled}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-slate/20 bg-paper text-left text-[13px] text-ink/50 hover:border-slate/40 hover:text-ink/70 transition-colors cursor-pointer"
                >
                  <span>Ongoing until paused</span>
                  <CalendarIcon className="w-4 h-4 text-slate/40" />
                </button>
                <input
                  ref={endHiddenRef}
                  type="date"
                  value=""
                  min={startDate || todayIso()}
                  onChange={(e) => setEndDate(e.target.value)}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="sr-only"
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* While the slider is in skeleton mode, also skeleton the recommendation
          block — otherwise the user sees "0 events" headlines computed against
          a null daily. Both render together once SWR has settled. */}
      {dailyCents == null ? (
        <div className="rounded-lg border border-slate/15 bg-slate/[0.02] p-3 space-y-2" aria-hidden="true">
          <div className="h-3 w-3/4 bg-slate/10 rounded animate-pulse" />
          <div className="h-3 w-1/2 bg-slate/10 rounded animate-pulse" />
        </div>
      ) : unknownReason ? (
        <NoRecommendationBlock
          reason={unknownReason}
          industryLabel={effectiveIndustry}
          industryMeta={industryMeta}
          hasIndustry={!!effectiveIndustry && benchmarkAvailable}
          hasAov={!!liveBusiness?.aov_cents}
          hasMargin={!!liveBusiness?.profit_margin_percent}
          hasPastMeta={pastCampaignCount > 0}
          hasShopify={!!liveBusiness?.aov_source && (liveBusiness.aov_source === "shopify_meta" || liveBusiness.aov_source === "shopify_all")}
          onOpenBrandKit={() => openPanel("brandkit")}
          onOpenIntegrations={() => openPanel("settings", { tab: "integrations" })}
        />
      ) : (
        <BlotContextBlock
          recommendation={blotRecommendation}
          recommendedDailyCents={recommendedDailyCents}
          dailyCents={dailyCents}
          isAtRecommendation={isAtRecommendation}
          projectedWeeklyEvents={projectedWeeklyEvents}
          hitsLearning={hitsLearning}
          shortWindow={shortWindow}
          longWindow={longWindow}
          hasReserve={hasReserve}
          reserveCents={reserveCents}
          statedTotalCents={statedTotalCents}
          currentCampaignCents={currentCampaignCents}
          windowDays={windowDays}
          eventName={eventName}
          singular={singular}
          showMath={showMath}
          onToggleMath={() => setShowMath((v) => !v)}
          onApply={applyRecommendation}
          disabled={disabled}
          calibrationDetail={calibrationDetail}
          confidence={confidence}
          cpaDerivationHint={cpaDerivationHint}
          hasPastData={hasPastData}
          usePastData={usePastData}
          onTogglePastData={setUsePastData}
        />
      )}

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout ? () => onChatAbout("budget") : undefined}
        onContinue={handleConfirm}
        continueDisabled={dailyCents <= 0}
        disabled={disabled}
      />
    </div>
  );
}

function derivedSublineText({ dailyCents, derivedTotalCents, windowDays, isOngoing }) {
  if (!dailyCents) return null;
  if (isOngoing) return "runs until you pause it";
  if (windowDays != null && derivedTotalCents != null) {
    // Bold the total so the user can glance at it without parsing the sentence.
    return (
      <>
        about <span className="font-semibold text-ink">{fmt(derivedTotalCents)}</span> over {windowDays} {windowDays === 1 ? "day" : "days"}
      </>
    );
  }
  return null;
}

/**
 * Unified context block. One adaptive sentence that absorbs both "what's
 * happening at your rate" and "what Blot thinks." Apply + Show logic live
 * inline underneath, not in a separate action row.
 *
 * Show logic collapses into a single prose paragraph instead of three
 * sub-sections (math, source, glossary) so the panel reads top-to-bottom
 * as a block of natural language rather than a document with sections.
 */
function BlotContextBlock({
  recommendation, recommendedDailyCents, dailyCents, isAtRecommendation,
  projectedWeeklyEvents, hitsLearning, shortWindow, longWindow,
  hasReserve, reserveCents, statedTotalCents, currentCampaignCents,
  windowDays, eventName, singular, showMath, onToggleMath, onApply, disabled,
  calibrationDetail,
  confidence,
  cpaDerivationHint,
  hasPastData,
  usePastData,
  onTogglePastData,
}) {
  const { totalBudgetCents, totalBudgetRangeCents, costPerEventCents, targetEvents, cpaSource, industryCpaCents, priceCentsUsed, avgRoasUsed, industryCategory } = recommendation;
  const industryLabel = industryCategory ? industryCategory.replace(/_/g, " ").toLowerCase() : null;

  // Daily range derived from the total budget range. Both endpoints divide by
  // 7 (weekly target). Only render the range when it spans more than ~10% —
  // tighter spreads are noise, not a meaningful band.
  const dailyRange = (() => {
    if (!totalBudgetRangeCents) return null;
    const lowDaily = Math.ceil(totalBudgetRangeCents.low / 7);
    const highDaily = Math.ceil(totalBudgetRangeCents.high / 7);
    if (highDaily <= lowDaily) return null;
    if ((highDaily - lowDaily) / Math.max(lowDaily, 1) < 0.1) return null;
    return { lowDaily, highDaily };
  })();

  // Standalone source sentence that sits under the Cost row in the receipt.
  // calibrationDetail is the authoritative signal — it's only set when the
  // user's past Meta campaigns actually contributed to the blend. cpaSource
  // alone is ambiguous (funnel_cascade can fire from L1/L2 platform overlays
  // even without past data).
  let sourceLine;
  if (calibrationDetail) {
    sourceLine = `Calibrated from your past Meta campaigns. See the breakdown above.`;
  } else if (cpaSource === "funnel_industry" || cpaSource === "funnel_cascade") {
    sourceLine = `${industryLabel ? industryLabel.charAt(0).toUpperCase() + industryLabel.slice(1) : "Industry"}-average impression costs and conversion rates. Your real campaign data will calibrate this once it runs.`;
  } else {
    sourceLine = industryLabel
      ? `${industryLabel.charAt(0).toUpperCase() + industryLabel.slice(1)} industry averages.`
      : "Industry averages.";
  }

  const headline = buildHeadline({
    dailyCents, recommendedDailyCents, isAtRecommendation,
    projectedWeeklyEvents, hitsLearning, shortWindow, longWindow,
    windowDays, eventName, dailyRange,
  });

  return (
    <div className="rounded-lg border border-slate/15 bg-slate/[0.02] p-3 space-y-3">
      {/* Blot mark + (optional) past-data toggle on the same row. The toggle
          only renders when calibrated past-campaign data actually exists —
          no point exposing a switch that toggles between "industry" and
          "industry" for users who have no Meta history yet. Flipping it off
          drops calibrated CPM/CTR from the blend in real time, so the
          recommendation, range, confidence, and breakdown all recompute. */}
      <div className="flex items-center justify-between">
        <Image
          src="/logo/primary.svg"
          alt="Blot"
          width={16}
          height={16}
          className="opacity-90"
        />
        {hasPastData && (
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={usePastData}
              onChange={(e) => onTogglePastData?.(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-slate/30 accent-plum cursor-pointer focus:ring-1 focus:ring-plum/30"
            />
            <span className="text-[11px] text-ink/65">Use past campaign data</span>
          </label>
        )}
      </div>

      {/* Confidence bar — user sees how much to trust the recommendation
          before reading the strategy paragraph. The whole bar is the click
          target for the show-logic toggle (was just the "Show logic" button
          tucked below; users missed it). */}
      {confidence && (
        <ConfidenceBar
          confidence={confidence}
          expanded={showMath}
          onToggle={onToggleMath}
        />
      )}

      {/* Reserve accounting line — live, updates as the user adjusts daily or
          dates. Shown whenever the user stated a total and any reserve remains. */}
      {hasReserve && (
        <p className="text-[11px] text-ink/55 leading-snug">
          Tracking <span className="font-medium text-ink">{fmt(currentCampaignCents)}</span> committed,{" "}
          <span className="font-medium text-ink">{fmt(reserveCents)}</span> remaining from your{" "}
          <span className="font-medium text-ink">{fmt(statedTotalCents)}</span> budget. Blot tracks the rest for scaling what works.
        </p>
      )}

      <div className="flex items-center gap-3">
        {!isAtRecommendation && (
          <>
            <button
              type="button"
              onClick={onApply}
              disabled={disabled}
              className="text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
            >
              Apply
            </button>
            <span className="text-ink/20">·</span>
          </>
        )}
        <button
          type="button"
          onClick={onToggleMath}
          className="inline-flex items-center gap-0.5 text-[12px] text-slate/60 hover:text-ink/70 transition-colors"
        >
          {showMath ? "Hide logic" : "Show logic"}
          <ChevronDownIcon className={`w-3 h-3 transition-transform ${showMath ? "rotate-180" : ""}`} />
        </button>
      </div>

      {showMath && (
        <div className="pl-5 pt-5 border-t border-slate/10 space-y-5">
          {/* Why this matters — combines the static learning-phase explainer
              with the situational headline (now scoped to just the analysis
              of the user's current selection — closing "Blot monitors..." line
              ends the block once, not in every variant). */}
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-ink/70 leading-snug">Why this matters</p>
            <p className="text-[12px] text-ink/70 leading-snug">
              Meta needs <span className="font-medium text-ink">50 {eventName} in 7 days per ad set</span> to exit{" "}
              <HighlightedTerm term="learning phase">learning phase</HighlightedTerm>. Below that, Meta stops improving your ads — costs go up and results drop off.
            </p>
            <p className="text-[12px] text-ink/70 leading-snug">{headline}</p>
            <p className="text-[12px] text-ink/70 leading-snug">
              Blot monitors every day and recalibrates from your real numbers, so we can scale what&apos;s winning.
            </p>
          </div>

          {/* Calibration breakdown — only renders when past Meta campaign
              data was blended in. Lets the user see exactly which numbers
              Blot used for the recommendation, what came from their account,
              and what came from industry averages. The receipt math below
              consumes the same blended values. */}
          {calibrationDetail && (
            <CalibrationBreakdown detail={calibrationDetail} eventName={eventName} />
          )}

          {/* Receipt math below the rationale — now the user reads the "why"
              first, then sees the derivation that produces the number. */}
          <div className="w-full space-y-3 pt-4 border-t border-slate/10">
            <MathRow
              label={`Target ${eventName} per week`}
              value={String(targetEvents)}
              hint="Meta's learning phase threshold."
            />
            <MathRow
              label={`Cost per ${singular}`}
              value={`× ${fmtPrecise(costPerEventCents)}`}
              hint={cpaDerivationHint || sourceLine}
            />
            <div className="border-t border-slate/15 my-2" />
            {/* Weekly spend reflects the ROUNDED recommended daily (×7), not
                the raw 50×CPA floor. Otherwise the receipt would read e.g.
                "Weekly $1,247 ÷ 7 = $180" which doesn't add up. Showing
                recommendedDailyCents × 7 keeps the math row internally
                consistent — and slightly more than the 50-event floor, which
                is the point: round up to land cleanly on a slider tick. */}
            <MathRow label="Weekly spend" value={fmt(recommendedDailyCents * 7)} />
            <MathRow label="÷ 7 days" value={`${fmt(recommendedDailyCents)} a day`} emphasis />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Empty-state variant of BlotContextBlock. Rendered when the simulator can't
 * make a budget recommendation — either because industry is missing/unmapped
 * or because the industry is Wave 2 regulated (political, gambling, etc.)
 * without sourced benchmarks yet. Either way, we refuse to bluff a number.
 *
 * The slider stays fully usable above — the user can still pick a budget.
 * Blot just doesn't claim an opinion it can't back up with real data.
 */
function NoRecommendationBlock({
  reason,
  industryLabel,
  industryMeta,
  hasIndustry,
  hasAov,
  hasMargin,
  hasPastMeta,
  hasShopify,
  onOpenBrandKit,
  onOpenIntegrations,
}) {
  const isWave2 = reason === "wave2_no_benchmarks";

  return (
    <div className="rounded-lg border border-slate/15 bg-slate/[0.02] p-3 space-y-2.5">
      <div className="flex items-start gap-2">
        <InformationCircleIcon className="w-3.5 h-3.5 text-slate/60 mt-0.5 shrink-0" />
        <div className="text-[12px] text-ink/80 leading-snug flex-1 min-w-0">
          {isWave2 ? (
            <>
              Blot doesn&apos;t have reliable benchmarks for{" "}
              <span className="font-medium text-ink">{industryLabel}</span> yet. Pick your own daily — Blot will calibrate from your campaign data once it runs.
              {industryMeta?.disclaimer && (
                <span className="block mt-1 text-[11px] text-ink/55">{industryMeta.disclaimer}</span>
              )}
            </>
          ) : (
            <>
              Blot can&apos;t recommend a budget yet. The slider above is fully usable — pick any daily, and Blot will calibrate from real numbers once the campaign runs. To get a stronger recommendation, add what&apos;s missing below.
            </>
          )}
        </div>
      </div>

      {!isWave2 && (
        <div className="pl-5 space-y-1.5">
          <ChecklistRow
            done={hasIndustry}
            label="Industry"
            hint="Sets CPM, CTR, CVR baselines"
            actionLabel="Add"
            onAction={onOpenBrandKit}
            required
          />
          <ChecklistRow
            done={hasAov}
            label="Average order value"
            hint="Sets profitability check"
            actionLabel="Set in step 7"
            onAction={null}
            required
          />
          <ChecklistRow
            done={hasMargin}
            label="Profit margin"
            hint="Sets profitability check"
            actionLabel="Set in step 7"
            onAction={null}
            required
          />
          <ChecklistRow
            done={hasPastMeta}
            label="Past Meta campaigns"
            hint="Calibrates against your real performance"
            actionLabel="Connect Meta"
            onAction={onOpenIntegrations}
            required={false}
          />
          <ChecklistRow
            done={hasShopify}
            label="Shopify"
            hint="Pulls AOV from real orders"
            actionLabel="Connect Shopify"
            onAction={onOpenIntegrations}
            required={false}
          />
        </div>
      )}
    </div>
  );
}

function ChecklistRow({ done, label, hint, actionLabel, onAction, required }) {
  return (
    <div className="flex items-start gap-2">
      <span
        className={`mt-0.5 w-3 h-3 rounded-full border shrink-0 flex items-center justify-center ${
          done ? "bg-emerald-500 border-emerald-500" : "border-slate/30"
        }`}
        aria-hidden="true"
      >
        {done && (
          <svg className="w-2 h-2 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={3.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        )}
      </span>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-1.5 flex-wrap">
          <span className={`text-[12px] ${done ? "text-ink/50 line-through decoration-slate/40" : "text-ink/80 font-medium"}`}>
            {label}
          </span>
          {!required && <span className="text-[10px] text-slate/45">optional</span>}
        </div>
        <p className="text-[11px] text-ink/45 leading-snug">{hint}</p>
      </div>
      {!done && actionLabel && (
        onAction ? (
          <button
            type="button"
            onClick={onAction}
            className="text-[11px] font-medium text-plum hover:text-plum/80 transition-colors shrink-0"
          >
            {actionLabel}
          </button>
        ) : (
          <span className="text-[11px] text-slate/45 shrink-0">{actionLabel}</span>
        )
      )}
    </div>
  );
}

// Confidence labels are user-facing copy. We use Low / Medium / High as
// what the user sees; the underlying enum still uses "moderate" internally
// to match terminology in resolveCalibratedMetrics + benchmark cascade.
const CONFIDENCE_LABEL = { high: "High", moderate: "Medium", low: "Low" };
const CONFIDENCE_FILL_PCT = { high: 100, moderate: 66, low: 33 };

/**
 * Compact confidence bar surfaced at the top of the BlotContextBlock so the
 * user immediately sees how trustworthy the recommendation is. Single
 * progress-bar visual: track + plum fill scaled to the confidence level.
 *
 * Description copy explains the reason for the level in one sentence — what
 * we have, what we're guessing. No dots, no per-metric breakdown (that lives
 * in the show-logic dropdown's CalibrationBreakdown).
 */
function ConfidenceBar({ confidence, expanded, onToggle }) {
  if (!confidence?.overall) return null;
  const level = confidence.overall;
  const label = CONFIDENCE_LABEL[level];
  const fillPct = CONFIDENCE_FILL_PCT[level];
  const description = describeConfidenceReason(confidence, label);
  const interactive = typeof onToggle === "function";

  const inner = (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[11px] font-medium text-ink/70">Recommendation confidence</p>
        <span className="flex items-center gap-1 text-[11px] font-medium text-ink">
          {label}
          {interactive && (
            <ChevronDownIcon
              className={`w-3 h-3 text-ink/50 transition-transform ${expanded ? "rotate-180" : ""}`}
            />
          )}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-slate/10 overflow-hidden">
        <div
          className="h-full bg-plum/60 rounded-full transition-[width] duration-300"
          style={{ width: `${fillPct}%` }}
          aria-label={`${label} confidence`}
        />
      </div>
      <p className="text-[11px] text-ink/55 leading-snug">{description}</p>
    </>
  );

  if (!interactive) return <div className="space-y-1.5">{inner}</div>;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={expanded}
      className="w-full text-left space-y-1.5 -mx-2 px-2 py-1 rounded-md hover:bg-slate/[0.04] transition-colors cursor-pointer"
    >
      {inner}
    </button>
  );
}

/**
 * One-sentence confidence reason. Adapts to which metrics are account-derived
 * vs industry-estimated so the "why" is concrete. Closes with a forward-looking
 * note about Blot recalibrating as real campaign data lands — softens the
 * uncertainty by setting the expectation that confidence improves over time.
 */
function describeConfidenceReason(confidence, label) {
  // CVR is the dominant uncertainty for Sales projections without past data.
  if (confidence.cvr === "low") {
    if (confidence.cpm === "high" || confidence.cpm === "moderate") {
      return `${label} confidence based on the data we have — your account has cost data, but conversion rate is still an industry estimate. Blot gets smarter as you run more campaigns.`;
    }
    return `${label} confidence based on the data we have — relying on industry estimates without your account data. Blot gets smarter as you run more campaigns.`;
  }
  // Edge cases when CVR isn't the bottleneck (future Shopify-CVR integration).
  if (label === "High") {
    return `${label} confidence based on the data we have — past performance from your account drives most of the projection.`;
  }
  return `${label} confidence based on the data we have — partial account data, partial industry estimate. Blot gets smarter as you run more campaigns.`;
}

/**
 * Three-column breakdown showing past vs industry vs blended for each funnel
 * input. Renders only when calibrationDetail is set (past Meta campaigns
 * actually contributed to the recommendation). The point is transparency:
 * the user sees both raw inputs Blot saw, and the blended values it used.
 *
 * CVR is shown as industry-only with a "—" in the past column so the user
 * sees explicitly that we don't blend product-specific lower-funnel rates.
 */
function CalibrationBreakdown({ detail, eventName }) {
  // Header copy adapts to:
  //   1. Whether matched-objective campaigns drove the blend, OR cross-obj
  //      fallback was used.
  //   2. Whether the user has the "Use past campaign data" toggle on or off.
  //      When off, switch the header from "Calibrated from N past campaigns"
  //      to a clear "past data turned off, using industry baseline" line so
  //      the user immediately understands why the past column is dashed out.
  let header;
  if (!detail.usePastData) {
    const n = detail.pastCampaignCount;
    header = `Past data turned off — using industry baseline (${n} past campaign${n === 1 ? "" : "s"} ignored)`;
  } else if (detail.fromMatched) {
    const n = detail.pastMatchedCount;
    header = `Calibrated from ${n} past ${eventName} campaign${n === 1 ? "" : "s"} on your account`;
  } else {
    const n = detail.pastCampaignCount;
    header = `Calibrated from ${n} past campaign${n === 1 ? "" : "s"} on your account (other objectives)`;
  }

  return (
    <div className="space-y-2.5">
      <p className="text-[11px] font-medium text-ink/70 leading-snug">{header}</p>

      <div className="rounded-md border border-slate/10 bg-paper/50 p-2.5 space-y-2">
        <div className="grid grid-cols-[minmax(0,1fr)_4rem_4rem_4rem] items-baseline gap-x-2.5 text-[10px] text-ink/45 uppercase tracking-wide font-medium">
          <span></span>
          <span className="text-right">Your past</span>
          <span className="text-right">Industry</span>
          <span className="text-right">Blot used</span>
        </div>
        <CalibrationRow
          label={<HighlightedTerm term="cpm">Cost per 1k views</HighlightedTerm>}
          past={detail.rawPastCpmCents != null ? fmtPrecise(detail.rawPastCpmCents) : "—"}
          industry={detail.industryCpmCents != null ? fmtPrecise(detail.industryCpmCents) : "—"}
          blended={detail.blendedCpmCents != null ? fmtPrecise(detail.blendedCpmCents) : "—"}
        />
        <CalibrationRow
          label={<HighlightedTerm term="link ctr">Link CTR</HighlightedTerm>}
          past={detail.rawPastCtrPct != null ? `${detail.rawPastCtrPct.toFixed(2)}%` : "—"}
          industry={detail.industryCtrPct != null ? `${detail.industryCtrPct.toFixed(2)}%` : "—"}
          blended={detail.blendedCtrPct != null ? `${detail.blendedCtrPct.toFixed(2)}%` : "—"}
        />
        <CalibrationRow
          label={<HighlightedTerm term="conversion rate">Conversion rate</HighlightedTerm>}
          past="—"
          industry={detail.industryCvrPct != null ? `${detail.industryCvrPct.toFixed(2)}%` : "—"}
          blended={detail.industryCvrPct != null ? `${detail.industryCvrPct.toFixed(2)}%` : "—"}
        />
      </div>
    </div>
  );
}

function CalibrationRow({ label, past, industry, blended }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_4rem_4rem_4rem] items-baseline gap-x-2.5">
      <span className="text-[11px] text-ink/65">{label}</span>
      <span className="text-[11px] text-ink/55 tabular-nums text-right">{past}</span>
      <span className="text-[11px] text-ink/55 tabular-nums text-right">{industry}</span>
      <span className="text-[11px] text-ink font-medium tabular-nums text-right">{blended}</span>
    </div>
  );
}

function MathRow({ label, value, hint, emphasis }) {
  const labelClass = emphasis
    ? "text-[12px] font-medium text-ink"
    : "text-[12px] text-ink/65";
  const valueClass = emphasis
    ? "text-[13px] font-semibold text-ink tabular-nums"
    : "text-[12px] text-ink/80 tabular-nums";
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className={labelClass}>{label}</span>
        <span className={valueClass}>{value}</span>
      </div>
      {hint && <p className="text-[11px] text-ink/40 leading-snug mt-0.5">{hint}</p>}
    </div>
  );
}

/**
 * Build the single adaptive headline sentence. Order of priority:
 *   1. Short window (below 7 days — urgent, blocks learning)
 *   2. Long window (over 30 days — user manually extended; surface scale advice)
 *   3. Empty budget
 *   4. At Blot's pick (confirm + explain)
 *   5. Above Blot's pick (describe + confirm is fine)
 *   6. Below Blot's pick (describe + recommend)
 *
 * Reserve tracking is rendered as a separate line inside BlotContextBlock,
 * not a headline variant — it's live accounting, not strategy advice.
 *
 * Every non-at-rec variant names Blot's recommended daily so the "Apply"
 * button always has clear context.
 */
function buildHeadline({
  dailyCents, recommendedDailyCents, isAtRecommendation,
  projectedWeeklyEvents, hitsLearning, shortWindow, longWindow,
  windowDays, eventName, dailyRange,
}) {
  // Render the recommended-daily phrase with the variance band when available.
  // The midpoint stays the slider tick; the range frames the natural CPM/CTR/
  // CVR variance so the user knows the precise dollar number is one point on
  // a continuum, not a guarantee.
  const recPhrase = dailyRange
    ? (
      <>
        <span className="font-medium text-ink">{fmt(dailyRange.lowDaily)}-{fmt(dailyRange.highDaily)} a day</span>{" "}
        <span className="text-ink/55">(midpoint {fmt(recommendedDailyCents)})</span>
      </>
    )
    : <span className="font-medium text-ink">{fmt(recommendedDailyCents)} a day</span>;
  if (shortWindow) {
    return (
      <>
        Your {windowDays}-day window is shorter than the 7 days Meta usually needs to find who your best customers are. Blot recommends{" "}
        {recPhrase} over at least 7 days to give learning a chance to complete.
      </>
    );
  }
  if (longWindow) {
    return (
      <>
        This budget runs {windowDays} days at the current rate. For a campaign this large, Blot recommends starting with a 7 to 14 day test at{" "}
        {recPhrase}, then scaling based on what works. Consider shortening the end date and keeping the rest in reserve.
      </>
    );
  }
  if (!dailyCents) {
    return (
      <>
        Pick a daily budget, or apply Blot&apos;s recommendation of{" "}
        {recPhrase}.
      </>
    );
  }
  if (isAtRecommendation) {
    return (
      <>
        This is your <HighlightedTerm term="learning phase">learning phase</HighlightedTerm> budget. Meta sees about{" "}
        <span className="font-medium text-ink">{projectedWeeklyEvents} {eventName} a week</span>{" "}
        at this rate, enough to find who your best customers are.
        {dailyRange && (
          <>
            {" "}Honest range given industry <HighlightedTerm term="cpm">CPM</HighlightedTerm> variance:{" "}
            <span className="font-medium text-ink">{fmt(dailyRange.lowDaily)}-{fmt(dailyRange.highDaily)} a day</span>.
          </>
        )}
      </>
    );
  }
  if (hitsLearning) {
    return (
      <>
        At this rate, Meta sees about{" "}
        <span className="font-medium text-ink">{projectedWeeklyEvents} {eventName} a week</span>, plenty to find who your best customers are. Blot&apos;s <HighlightedTerm term="learning phase">learning phase</HighlightedTerm> budget is{" "}
        {recPhrase}.
      </>
    );
  }
  return (
    <>
      At this rate, Meta sees about{" "}
      <span className="font-medium text-ink">{projectedWeeklyEvents} {eventName} a week</span>. It needs 50 to reliably find who your best customers are. Blot&apos;s <HighlightedTerm term="learning phase">learning phase</HighlightedTerm> budget is{" "}
      {recPhrase}. Going lower stretches learning out and risks higher costs across the whole campaign.
    </>
  );
}
