"use client";

import { useState, useCallback, useMemo } from "react";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
  BanknotesIcon,
  CalendarIcon,
  ChevronDownIcon,
  ChevronRightIcon,
} from "@heroicons/react/24/outline";
import { useBusinessLogo } from "./useBusinessLogo";

/**
 * Strategist budget+schedule card — input surface for the user. Reasoning
 * about source/match/exclusions lives in chat (the LLM articulates from
 * `recommendation.relevance_match` and `recommendation.funnel_estimate` per
 * the system prompt). This card surfaces:
 *   - Recommendation as a header subtitle (small)
 *   - Daily / max review window / start (the choices the user makes)
 *   - Risk rules (collapsible)
 *   - Inline footer: source + range + force-use link (compact, low-visual-weight)
 *
 * Adaptive layout per strategy.case (option picker for daily_below_floor /
 * total_only / frontload_eligible). Risk rules always available when set.
 */

const fmtMoney = (cents) => cents == null ? "?" : `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function sourceLabel(source, rec) {
  if (source === "calibrated_past_campaigns") return "your past Meta campaigns";
  if (source === "relevance_matched_funnel") {
    // AI Call A — past ad sets that matched this campaign's product +
    // audience + funnel stage. Sized against the worst-performing matched
    // ad set's CPA so the recommendation survives the harder case.
    const q = rec?.relevance_match?.match_quality;
    return `matched past ad sets (${q || "match"})`;
  }
  if (source === "funnel_estimator_sourced") {
    // AI Call B — sourced industry benchmarks (CPM × CTR × CVR ranges with
    // citations). Sized at the conservative high-CPM end.
    return "AI-sourced industry benchmarks";
  }
  if (source === "benchmarks_funnel") {
    const layer = rec?.projected_layer ? ` (layer ${rec.projected_layer})` : "";
    return `static benchmarks${layer}`;
  }
  if (source === "benchmarks_published_cpa") {
    const layer = rec?.projected_layer ? ` (layer ${rec.projected_layer})` : "";
    return `static published CPA${layer}`;
  }
  return "industry benchmarks";
}

/**
 * Should we render the "Use my past data anyway" affordance?
 *   - Past data must have existed (relevanceMatcher ran AND saw ad sets)
 *   - Match quality is weak / none (or stat-power failed)
 *   - User hasn't already opted in
 */
function shouldShowForceUsePastData(recommendation, existingBudget) {
  const m = recommendation?.relevance_match;
  if (!m) return false;
  if (existingBudget?.force_use_past_data === true) return false;
  // The matcher saw past data when excluded_ad_sets is non-empty (filter
  // dropped them) OR matched_ad_sets is non-empty (it just didn't pass the
  // stat-power gate).
  const sawPastData = (m.excluded_ad_sets?.length || 0) > 0 || (m.matched_ad_sets?.length || 0) > 0;
  if (!sawPastData) return false;
  // Show when match was weak/none OR stat-power didn't pass
  return m.match_quality === "weak" || m.match_quality === "none" || !m.stat_power_passed;
}

export default function StrategistBudgetScheduleCard({
  request,
  conversationId,
  onSendMessage,
  disabled,
  superseded = false,
}) {
  const reason = request?.reason || null;
  const logoUrl = useBusinessLogo();
  const recommendation = request?.prefill?.recommendation || null;
  const strategy = request?.prefill?.strategy || null;
  const existingBudget = request?.prefill?.budget_intent || null;

  const recommendedDailyCents = strategy?.recommended_daily_cents ?? recommendation?.recommended_daily_cents ?? null;
  const recommendedDurationDays = strategy?.recommended_duration_days ?? 7;
  const projectedCpaCents = recommendation?.projected_cpa_cents ?? null;
  const projectedSource = recommendation?.projected_source || "industry_benchmarks";
  const projectedRange = recommendation?.projected_cpa_range_cents ?? null;
  const breakEvenCpaCents = recommendation?.break_even_cpa_cents ?? null;
  const profitable = recommendation?.profitable !== false;
  const kase = strategy?.case || "default";
  const options = strategy?.options || [];
  const frontload = strategy?.frontload_option || null;
  const honored = strategy?.honored_user_inputs || [];
  const warnings = strategy?.warnings || [];
  // Past-data affordances — both keyed off the relevance match output
  const isForceUseActive = existingBudget?.force_use_past_data === true;
  const showForceUseButton = shouldShowForceUsePastData(recommendation, existingBudget);
  const [forceUseSubmitting, setForceUseSubmitting] = useState(false);

  // Initial selection: when classifier gave 2+ options, default to first
  // (which is the "respected user input" path or "steady recommended").
  // Otherwise fall back to recommendation numbers.
  //
  // Priority ordering matters: if existingBudget.period is "lifetime" the
  // amount is a TOTAL (e.g. "$2k") not a daily — using it as the daily
  // prefill would render "$2000/day", which is wrong. Options always carry
  // a per-day number, so they outrank a non-daily existingBudget.
  const initialOption = options[0] || null;
  const existingIsDaily = existingBudget?.period === "daily" && Number.isFinite(existingBudget?.amount_cents);
  const initialDaily = (existingIsDaily ? existingBudget.amount_cents : null)
    ?? initialOption?.daily_cents
    ?? recommendedDailyCents
    ?? null;
  const initialDuration = existingBudget?.duration_days
    ?? initialOption?.duration_days
    ?? recommendedDurationDays;

  const [selectedOptionLabel, setSelectedOptionLabel] = useState(initialOption?.label || null);
  const [dailyDollars, setDailyDollars] = useState(
    initialDaily != null ? Math.round(initialDaily / 100).toString() : ""
  );
  const [duration, setDuration] = useState(initialDuration);
  // The card UI is daily-pacing always — the input is labeled "/day" and
  // initialDaily is a per-day number even when the user stated a total.
  // Force period="daily" on submit so the API stores a coherent shape; the
  // user's lifetime intent is preserved in stated_shape ("total").
  const [period] = useState("daily");
  const [startMode, setStartMode] = useState(existingBudget?.start_date ? "scheduled" : "today");
  const [startDate, setStartDate] = useState(existingBudget?.start_date || todayIso());
  const [showRiskRules, setShowRiskRules] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  const dailyCents = useMemo(() => {
    const n = parseInt(dailyDollars, 10);
    return Number.isFinite(n) && n > 0 ? n * 100 : null;
  }, [dailyDollars]);

  const totalCents = useMemo(() => {
    if (dailyCents == null || !duration) return null;
    return dailyCents * duration;
  }, [dailyCents, duration]);

  const effectiveStart = startMode === "today" ? todayIso() : startDate;
  const isValid = dailyCents != null && duration > 0 && !!effectiveStart;
  const isLocked = disabled || submitting || submitted;

  const handleSelectOption = (opt) => {
    setSelectedOptionLabel(opt.label);
    setDailyDollars(Math.round(opt.daily_cents / 100).toString());
    setDuration(opt.duration_days);
  };

  /**
   * Force-use override — user opts in to project from past Meta data even
   * when relevanceMatcher's stat-power gate failed. POSTs to intake-submit
   * with card_type "force_use_past_data"; on success, sends the trigger
   * message so the strategist re-runs computeBudgetRecommendation with the
   * flag set + widens the projected range to honor uncertainty.
   */
  const handleForceUsePastData = useCallback(async () => {
    if (forceUseSubmitting) return;
    setForceUseSubmitting(true);
    try {
      const res = await fetch("/api/strategist/intake-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          card_type: "force_use_past_data",
          conversation_id: conversationId,
          enabled: true,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "save_failed");
      }
      const data = await res.json();
      if (data?.trigger_message) onSendMessage?.(data.trigger_message);
    } catch (err) {
      console.error("[StrategistBudgetScheduleCard] force-use submit failed:", err);
    } finally {
      setForceUseSubmitting(false);
    }
  }, [forceUseSubmitting, conversationId, onSendMessage]);

  const handleSubmit = useCallback(async () => {
    if (!isValid || submitting || submitted) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      // Card sends user CHOICES only. Risk rules (kill / refresh / scale)
      // live on blot_decisions.budget_strategy server-side and are NOT
      // round-tripped through this submit — they'd be stale if the card
      // sat in chat history while projected CPA shifted, and trusting the
      // client with derived values is a tampering risk anyway. The server
      // recomputes them fresh on the next strategist turn.
      const res = await fetch("/api/strategist/intake-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          card_type: "budget_schedule",
          conversation_id: conversationId,
          amount_cents: dailyCents,
          period,
          duration_days: duration,
          start_date: effectiveStart,
          stated_shape: strategy?.stated_shape ?? null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "save_failed");
      }
      const data = await res.json();
      setSubmitted(true);
      if (data?.trigger_message) onSendMessage?.(data.trigger_message);
    } catch (err) {
      console.error("[StrategistBudgetScheduleCard] submit failed:", err);
      setSubmitError(err.message || "save_failed");
    } finally {
      setSubmitting(false);
    }
  }, [isValid, submitting, submitted, conversationId, dailyCents, duration, period, effectiveStart, strategy, onSendMessage]);

  // Multi-option layout shows when the classifier gave us 2+ paths to pick
  // between (daily_below_floor, total_only, frontload_eligible, default+frontload).
  const showOptionPicker = options.length >= 2;

  return (
    <div className={`mt-3 rounded-xl border overflow-hidden shadow-sm transition-opacity ${
      superseded ? "border-slate/15 bg-slate/5 opacity-60" : "border-plum/25 bg-plum/5"
    }`}>
      {/* Header — recommendation embedded as right-aligned subtitle */}
      <div className={`px-4 py-3 border-b flex items-center gap-3 ${
        superseded ? "border-slate/10" : "border-plum/15"
      }`}>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt=""
            className={`w-10 h-10 rounded-md object-cover bg-paper ${superseded ? "grayscale" : ""}`}
          />
        ) : (
          <div className={`w-10 h-10 rounded-md border flex items-center justify-center ${
            superseded ? "bg-slate/10 border-slate/15" : "bg-plum/10 border-plum/15"
          }`}>
            <BanknotesIcon className={`w-5 h-5 ${superseded ? "text-slate/50" : "text-plum/70"}`} />
          </div>
        )}
        <div className="flex flex-col gap-0.5 min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[14px] font-semibold text-ink truncate">Budget &amp; review window</span>
            {!submitted && recommendedDailyCents != null && (
              <span className="text-[12px] text-ink/60 tabular-nums shrink-0">
                Blot suggests <span className="font-semibold text-ink">{fmtMoney(recommendedDailyCents)}/day</span> &middot; {recommendedDurationDays}d
              </span>
            )}
            {superseded && (
              <span className="text-[10px] uppercase tracking-wide font-medium text-slate/60 bg-slate/10 border border-slate/15 px-1.5 py-0.5 rounded shrink-0">
                Replaced
              </span>
            )}
          </div>
          {reason && <span className="text-[12px] leading-snug text-ink/60">{reason}</span>}
          {superseded && (
            <span className="text-[11px] leading-snug text-slate/55 italic mt-0.5">
              A newer card replaced this one. Scroll down to continue.
            </span>
          )}
        </div>
      </div>

      <div className="px-4 py-3 flex flex-col gap-4">
        {/*
          Post-submit lock: pointer-events-none + opacity-60 freezes every
          descendant so option chips, period buttons, frontload chip, and
          risk rules toggle stop responding once the user clicks Continue.
          submitError + submitted footer stay outside this wrapper so the
          "Saved" confirmation remains visible. Re-applies flex/gap so
          spacing is preserved.
        */}
        <div
          className={`flex flex-col gap-4 ${submitted ? "pointer-events-none opacity-60" : ""}`}
          aria-disabled={submitted || undefined}
        >
        {/* Honored inputs banner — shown when Blot respected something the user said. */}
        {honored.length > 0 && (
          <div className="text-[11px] text-ink/55 leading-snug px-1">
            Respecting: {humanize(honored)}.
          </div>
        )}

        {/*
          Math anchor. While the user is editing, this shows Blot's
          recommendation (`recommendedDailyCents`). After submit, it swaps
          to show what the user ACTUALLY locked in (their `dailyCents` +
          `duration` from local state — which is exactly what the API
          received). Without this swap, the panel keeps citing the
          recommended $X even though the user committed $Y, which made the
          frozen card visually contradict the saved state.
        */}
        {/* Profitability concern — only when projected CPA exceeds break-even.
            Compact inline (the strategist articulates the why in chat). */}
        {!submitted && !profitable && breakEvenCpaCents != null && projectedCpaCents != null && (
          <div className="flex items-start gap-1.5 text-[12px] text-amber-800 leading-snug">
            <ExclamationTriangleIcon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-700" />
            <span>
              Projected CPA {fmtMoney(projectedCpaCents)} exceeds break-even {fmtMoney(breakEvenCpaCents)}.
            </span>
          </div>
        )}

        {/* Locked-in confirmation — replaces the recommendation header
            after submit so the user sees what they committed to. */}
        {submitted && dailyCents != null && (
          <div className="flex items-start gap-1.5 text-[12px] text-emerald-700 leading-snug">
            <CheckCircleIcon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Locked in {fmtMoney(dailyCents)}/day &middot; {duration}d max review &middot; {totalCents != null ? `${fmtMoney(totalCents)} max exposure` : ""}
              {recommendedDailyCents != null && recommendedDailyCents !== dailyCents
                ? `. Blot's recommendation was ${fmtMoney(recommendedDailyCents)}/day.`
                : "."}
            </span>
          </div>
        )}

        {/* Option picker — only when classifier surfaced 2+ paths */}
        {showOptionPicker && (
          <div className="flex flex-col gap-2">
            <label className="text-[12px] text-slate/60">Pick a path</label>
            <div className="flex flex-col gap-2">
              {options.map((opt) => {
                const active = selectedOptionLabel === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => handleSelectOption(opt)}
                    disabled={isLocked}
                    className={`text-left px-3 py-2.5 rounded-lg border transition-colors disabled:opacity-50 ${active ? "border-plum bg-plum/10" : "border-slate/20 bg-paper hover:bg-slate/5"}`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13px] font-medium text-ink">{opt.label}</span>
                      <span className="text-[12px] text-ink/70 tabular-nums">
                        {fmtMoney(opt.daily_cents)}/day &middot; {opt.duration_days}d &middot; {fmtMoney(opt.total_cents)} total
                      </span>
                    </div>
                    <p className="text-[11px] text-ink/55 leading-snug mt-0.5">{opt.why}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Daily / Duration / Start — always editable */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] text-slate/60">Daily</label>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <span className="text-[14px] text-slate/40 pl-2.5 select-none">$</span>
              <input
                type="text"
                inputMode="numeric"
                value={dailyDollars}
                onChange={(e) => { setDailyDollars(e.target.value.replace(/[^0-9]/g, "")); setSelectedOptionLabel(null); }}
                placeholder="100"
                disabled={isLocked}
                className="w-full text-[14px] text-ink bg-transparent px-1.5 py-1.5 outline-none tabular-nums"
              />
              <span className="text-[12px] text-slate/40 pr-2.5 select-none">/ day</span>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] text-slate/60">Max review window</label>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <input
                type="text"
                inputMode="numeric"
                value={duration}
                onChange={(e) => { const v = parseInt(e.target.value.replace(/[^0-9]/g, ""), 10); setDuration(Number.isFinite(v) ? v : ""); setSelectedOptionLabel(null); }}
                disabled={isLocked || kase === "deadline_locked"}
                className="w-full text-[14px] text-ink bg-transparent px-2.5 py-1.5 outline-none tabular-nums"
              />
              <span className="text-[12px] text-slate/40 pr-2.5 select-none">days</span>
            </div>
          </div>
        </div>

        {totalCents != null && (
          <div className="text-[11px] text-ink/55 leading-snug px-1">
            Maximum exposure: {fmtMoney(totalCents)}. Kill rules below cap real spend.
          </div>
        )}

        {/* Period + Start */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] text-slate/60 mr-1">Start:</span>
          <button
            type="button"
            onClick={() => setStartMode("today")}
            disabled={isLocked}
            className={`text-[13px] px-3 py-1.5 rounded-md border transition-colors disabled:opacity-50 ${startMode === "today" ? "border-plum bg-plum/10 text-ink" : "border-slate/20 bg-paper text-ink/70 hover:bg-slate/5"}`}
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setStartMode("scheduled")}
            disabled={isLocked}
            className={`text-[13px] px-3 py-1.5 rounded-md border transition-colors disabled:opacity-50 ${startMode === "scheduled" ? "border-plum bg-plum/10 text-ink" : "border-slate/20 bg-paper text-ink/70 hover:bg-slate/5"}`}
          >
            <CalendarIcon className="w-3.5 h-3.5 inline mr-1 -mt-0.5" /> Pick a date
          </button>
          {startMode === "scheduled" && (
            <input
              type="date"
              value={startDate}
              min={todayIso()}
              onChange={(e) => setStartDate(e.target.value)}
              disabled={isLocked}
              className="text-[13px] text-ink bg-paper border border-slate/20 rounded-md px-2 py-1.5 outline-none focus:ring-1 focus:ring-plum/30"
            />
          )}
        </div>

        {/* Frontload chip — only when not already promoted via options */}
        {frontload?.eligible && !showOptionPicker && (
          <div className="rounded-lg border border-amber-200/70 bg-amber-50/50 px-3 py-2">
            <p className="text-[12px] text-ink/75 leading-snug">
              <strong className="text-ink">Frontload alternative:</strong> {fmtMoney(frontload.daily_cents)}/day &times; {frontload.duration_days}d compresses the decision window. Use when you need a faster signal — but it concentrates risk.
            </p>
          </div>
        )}

        {/* Risk Rules — collapsible */}
        {strategy?.kill_cpa_cents != null && (
          <button
            type="button"
            onClick={() => setShowRiskRules((v) => !v)}
            className="flex items-center gap-1 text-[12px] text-ink/65 hover:text-ink transition-colors px-1"
          >
            {showRiskRules ? <ChevronDownIcon className="w-3.5 h-3.5" /> : <ChevronRightIcon className="w-3.5 h-3.5" />}
            <span>Risk rules Blot will watch</span>
          </button>
        )}
        {showRiskRules && strategy && (
          <div className="rounded-lg border border-slate/15 bg-paper px-3 py-2.5">
            <ul className="text-[12px] text-ink/70 leading-relaxed space-y-1">
              {strategy.kill_cpa_cents != null && (
                <li>Kill if CPA exceeds <strong>{fmtMoney(strategy.kill_cpa_cents)}</strong> by day {strategy.kill_at_day}.</li>
              )}
              {strategy.refresh_if_conversions_below != null && (
                <li>Refresh creative if conversions under <strong>{strategy.refresh_if_conversions_below}</strong> by day {strategy.refresh_at_day}.</li>
              )}
              {strategy.scale_if_cpa_below_cents != null && (
                <li>Scale if CPA below <strong>{fmtMoney(strategy.scale_if_cpa_below_cents)}</strong> by day {strategy.scale_at_day}.</li>
              )}
              {totalCents != null && (
                <li>Max exposure: <strong>{fmtMoney(totalCents)}</strong>.</li>
              )}
            </ul>
          </div>
        )}

        {warnings.length > 0 && (
          <div className="flex flex-col gap-1.5">
            {warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-2 px-3 py-2 rounded-md border border-amber-200/60 bg-amber-50/50">
                <ExclamationTriangleIcon className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <p className="text-[12px] text-ink/75 leading-snug">{w.message}</p>
              </div>
            ))}
          </div>
        )}

        {/* Compact footer — source attribution + projection range + force-use
            link, all on one visually-quiet line. The strategist articulates
            the matched/excluded ad sets and AI sources in chat (system
            prompt drives this), so the card just shows the headline. */}
        {!submitted && projectedCpaCents != null && (
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[11px] text-ink/45 pt-1 border-t border-slate/10">
            <span>
              {fmtMoney(projectedCpaCents)} projected CPA
              {projectedRange && (
                <> &middot; range {fmtMoney(projectedRange.low)}–{fmtMoney(projectedRange.high)}</>
              )}
              <> &middot; from {sourceLabel(projectedSource, recommendation)}</>
            </span>
            {showForceUseButton && (
              <button
                type="button"
                onClick={handleForceUsePastData}
                disabled={forceUseSubmitting || isLocked}
                className="text-plum/80 hover:text-plum underline-offset-2 hover:underline disabled:opacity-50"
              >
                {forceUseSubmitting ? "Switching…" : "Use my past data anyway"}
              </button>
            )}
            {isForceUseActive && (
              <span className="text-amber-700 italic">
                Using past data &middot; range widened
              </span>
            )}
          </div>
        )}

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!isValid || isLocked}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-paper bg-plum hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed px-3.5 py-1.5 rounded-md transition-colors"
          >
            {submitting ? (<><ArrowPathIcon className="w-3.5 h-3.5 animate-spin" /> Saving…</>) : "Continue"}
          </button>
        </div>
        </div>

        {submitError && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-red-200/60 bg-red-50/50">
            <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/75 leading-snug">Couldn&apos;t save: {submitError}. Try again.</p>
          </div>
        )}
        {submitted && (
          <div className="flex items-center gap-1.5">
            <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
            <p className="text-[12px] text-ink/60">Saved. Continuing the plan…</p>
          </div>
        )}
      </div>
    </div>
  );
}

function humanize(honored) {
  const map = {
    stated_daily: "your daily target",
    stated_total: "your total budget",
    stated_duration: "your duration",
    stated_deadline: "your deadline",
    stated_volume_target: "your volume target",
    stated_roas_target: "your ROAS target",
    stated_cpa_cap: "your CPA cap",
    stated_vague_descriptor: "your sizing intent",
  };
  return honored.map((k) => map[k] || k).join(", ");
}
