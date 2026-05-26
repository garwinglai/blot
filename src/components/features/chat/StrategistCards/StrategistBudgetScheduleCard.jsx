"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { mutate as globalMutate } from "swr";
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ArrowPathIcon,
  BanknotesIcon,
  CalendarIcon,
} from "@heroicons/react/24/outline";
import { useBusinessLogo } from "./useBusinessLogo";

/**
 * Strategist budget+schedule card — INPUTS ONLY.
 *
 * Every recommendation, projection, range, source citation, profitability
 * concern, risk rule, warning, and option chip lives in Blot's chat
 * response, not on this card. The card's job is to collect the user's
 * choices: daily amount, how many days (or ongoing), and start date.
 *
 * Prefill is USER-INPUT ONLY. The card opens empty when the user hasn't
 * stated a budget — pre-filling with Blot's recommendation pushes a number
 * the user didn't ask for and makes them feel locked in. Recommendation
 * lives in chat only, and only when the user explicitly asks for it (via
 * the consult_budget_assessment tool the runBlot LLM controls).
 *
 * Prefill sources, in priority:
 *   1. existingBudget — user already submitted once, they're editing.
 *   2. extraction.stated_daily_cents — user said "$100/day" in chat.
 *   3. extractedFromOptions — user stated a total/weekly/monthly; Blot
 *      split into daily-pacing but the user's intent is preserved.
 */

const fmtMoney = (cents) => cents == null ? "?" : `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export default function StrategistBudgetScheduleCard({
  request,
  conversationId,
  onSendMessage,
  disabled,
  superseded = false,
  // Embedded mode (currently unused; kept for prop-shape stability).
  embedded = false,
  onChange,
  initialValue,
}) {
  const reason = request?.reason || null;
  const logoUrl = useBusinessLogo();
  const strategy = request?.prefill?.strategy || null;
  // The same recommendation the LLM is required to cite in chat (per
  // requestIntakeCard's preamble). Used as the fallback source for the
  // "Use Blot's recommendation" button when strategy is missing or stale —
  // strategy is only refreshed when intakeNextField === "budget_intent", but
  // budget_recommendation persists across turns and is what chat narrates.
  const recommendation = request?.prefill?.recommendation || null;
  const existingBudget = request?.prefill?.budget_intent || null;
  // What the user stated IN CHAT this turn (extracted by extract_budget_intent
  // before the card surfaces). Used to prefill the user's OWN number — we
  // never silently overwrite "$100/day" with Blot's $2,525 floor. Chat
  // explains the math; the card honors what the user said.
  const extraction = request?.prefill?.budget_extraction || null;

  // Recommended numbers are NOT used as fallback prefills anymore. Card
  // opens empty when the user hasn't expressed a budget — pre-filling with
  // Blot's recommendation pushes a number the user didn't ask for and
  // makes them feel locked-in before they engage. Recommendation lives in
  // chat only, and only when the user explicitly asks for it.
  // Kept for the deadline-locked duration-field disable below. Not surfaced
  // as copy.
  const kase = strategy?.case || "default";

  // existingBudget with period="lifetime" carries a TOTAL not a daily —
  // using it as the daily prefill would render "$2000/day", which is wrong.
  // Skip non-daily existing budgets.
  const existingIsDaily = existingBudget?.period === "daily" && Number.isFinite(existingBudget?.amount_cents);

  // Resolve what the user stated this turn into a (daily, duration) pair
  // we can prefill. Three shapes:
  //   1. stated_daily_cents → use directly (user said "$100/day").
  //   2. stated_total_cents with stated_period in {total, weekly, monthly} →
  //      pick from strategy.options. Blot's pick: the option that respects
  //      the user's pace (first option for weekly/monthly below_floor; the
  //      conservative 7-day version for total_only).
  //   3. Nothing usable → null.
  //
  // For total_only / weekly_period / monthly_period the strategy.options
  // array is the source of truth: computeBudgetStrategy already split the
  // user's total into runnable (daily, duration) pairs that match what the
  // chat narrates. Reading them here keeps card and chat in sync — versus
  // re-doing total/7 client-side, which would drift the moment the strategy
  // changes how it splits totals.
  const extractedFromOptions = (() => {
    if (!extraction || !Array.isArray(strategy?.options) || strategy.options.length === 0) return null;
    if (extraction.stated_period === "total" && extraction.stated_total_cents) {
      // Conservative 7-day is options[1] for total_only — full learning
      // window, lower per-day risk. Fall back to options[0] if only one
      // option exists.
      const opt = strategy.options[1] || strategy.options[0];
      return { daily_cents: opt.daily_cents ?? null, duration_days: opt.duration_days ?? null };
    }
    if ((extraction.stated_period === "weekly" || extraction.stated_period === "monthly") && extraction.stated_total_cents) {
      // Honor the user's stated pace — that's options[0] in both
      // below_floor (Stay at $D/day, run longer) and above_floor
      // (Translate to $D/day × 7) branches.
      const opt = strategy.options[0];
      return { daily_cents: opt?.daily_cents ?? null, duration_days: opt?.duration_days ?? null };
    }
    return null;
  })();

  // Prefill cascade (priority top-to-bottom) — ALL sources are user-stated:
  //   1. existingBudget — user already submitted the card once, they're editing.
  //   2. extraction.stated_daily_cents — user said "$100/day" in chat this turn.
  //   3. extractedFromOptions — user stated a total/weekly/monthly, Blot
  //      split it into the daily-pacing the card requires. The user's
  //      number is preserved (just translated to daily).
  // No recommendation fallback: when the user hasn't said anything, the
  // fields open empty. The user has to type a number to submit, which keeps
  // the recommendation opt-in (they can ask Blot in chat for a number).
  const initialDaily = (existingIsDaily ? existingBudget.amount_cents : null)
    ?? (extraction?.stated_daily_cents ?? null)
    ?? extractedFromOptions?.daily_cents
    ?? null;
  const initialDuration = existingBudget?.duration_days
    ?? extraction?.stated_duration_days
    ?? extractedFromOptions?.duration_days
    ?? null;

  // Every value in the cascade is user-originated now (no recommendation
  // fallback), so use plain dollar rounding for the input string. The
  // tidy-rounder (roundDailyForDisplayDollars) was used for Blot-computed
  // recommendations to match chat copy; it's no longer needed here because
  // chat doesn't pre-state a number for the card to mirror.
  const [dailyDollars, setDailyDollars] = useState(
    initialDaily == null ? "" : Math.round(initialDaily / 100).toString()
  );
  const [duration, setDuration] = useState(initialDuration ?? "");
  // Ongoing campaigns have no end date. When checked, the duration input is
  // disabled, total-exposure math is suppressed, and the submit sends
  // duration_days: null + is_ongoing: true to the server.
  const [isOngoing, setIsOngoing] = useState(existingBudget?.is_ongoing === true);
  // The card UI is daily-pacing always — the input is labeled "/day" and
  // initialDaily is a per-day number even when the user stated a total.
  // Force period="daily" on submit so the API stores a coherent shape; the
  // user's lifetime intent is preserved in stated_shape ("total").
  const [period] = useState("daily");
  const [startMode, setStartMode] = useState(existingBudget?.start_date ? "scheduled" : "today");
  const [startDate, setStartDate] = useState(existingBudget?.start_date || todayIso());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  const dailyCents = useMemo(() => {
    const n = parseInt(dailyDollars, 10);
    return Number.isFinite(n) && n > 0 ? n * 100 : null;
  }, [dailyDollars]);

  // Daily falls back from strategy → budget_recommendation. The card and chat
  // must read the same projection-anchored number; we can't derive a sensible
  // replacement client-side because the server cascade uses projected_cpa
  // (LLM-estimated, typically much lower than break-even), and using
  // break-even as a proxy overshoots by ~7x. If both sources are null, the
  // button must hide rather than show a wrong number.
  const recommendedDailyCents =
    strategy?.recommended_daily_cents ??
    recommendation?.recommended_daily_cents ??
    null;
  const recommendedDurationDays =
    strategy?.recommended_duration_days ??
    (Number.isFinite(recommendedDailyCents) && recommendedDailyCents > 0 ? 7 : null);
  const hasRecommendation =
    Number.isFinite(recommendedDailyCents) &&
    recommendedDailyCents > 0 &&
    Number.isFinite(recommendedDurationDays) &&
    recommendedDurationDays > 0;

  const applyRecommended = useCallback(() => {
    if (!hasRecommendation) return;
    setDailyDollars(Math.round(recommendedDailyCents / 100).toString());
    setDuration(recommendedDurationDays);
    setIsOngoing(false);
  }, [hasRecommendation, recommendedDailyCents, recommendedDurationDays]);

  const totalCents = useMemo(() => {
    // Ongoing campaigns have no defined end date, so there is no max exposure
    // to compute. Suppress the number entirely.
    if (isOngoing) return null;
    if (dailyCents == null || !duration) return null;
    return dailyCents * duration;
  }, [dailyCents, duration, isOngoing]);

  const effectiveStart = startMode === "today" ? todayIso() : startDate;
  const isValid = dailyCents != null && (isOngoing || duration > 0) && !!effectiveStart;
  const isLocked = disabled || submitting || submitted;

  // Embedded mode — bubble validated payload up to the wizard on every
  // change. Standalone mode ignores this entirely (no embedded prop set,
  // no onChange handler). Effect runs cheaply and only fires when the
  // composed payload actually changes (deps cover all input fields).
  useEffect(() => {
    if (!embedded || !onChange) return;
    if (!isValid) {
      onChange(null);
      return;
    }
    onChange({
      card_type: "budget_schedule",
      amount_cents: dailyCents,
      period,
      duration_days: isOngoing ? null : duration,
      is_ongoing: isOngoing,
      start_date: effectiveStart,
      stated_shape: strategy?.stated_shape ?? null,
    });
  }, [embedded, onChange, isValid, dailyCents, duration, isOngoing, period, effectiveStart, strategy?.stated_shape]);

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
          // Ongoing campaigns post duration_days: null so the server doesn't
          // re-store a stale finite duration from a prior submit. The server
          // honors is_ongoing as the source of truth.
          duration_days: isOngoing ? null : duration,
          is_ongoing: isOngoing,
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
      // Optimistically stamp confirmed_at into the SWR cache for this
      // conversation. ActiveCardPill reads working_draft.user_inputs from
      // conversationData to decide whether the latest intake card is done;
      // without this, the pill stays visible from submit until the chat
      // stream's onDone fires mutate() seconds later.
      if (conversationId) {
        globalMutate(
          `/api/conversations/${conversationId}`,
          (prev) => {
            if (!prev?.conversation?.metadata) return prev;
            const meta = prev.conversation.metadata;
            const wd = meta.working_draft || {};
            const ui = wd.user_inputs || {};
            return {
              ...prev,
              conversation: {
                ...prev.conversation,
                metadata: {
                  ...meta,
                  working_draft: {
                    ...wd,
                    user_inputs: {
                      ...ui,
                      budget_intent: {
                        ...(ui.budget_intent || {}),
                        amount_cents: dailyCents,
                        period,
                        duration_days: isOngoing ? null : duration,
                        is_ongoing: isOngoing,
                        start_date: effectiveStart,
                        confirmed_at: new Date().toISOString(),
                      },
                    },
                  },
                },
              },
            };
          },
          { revalidate: false }
        );
      }
      if (data?.trigger_message) {
        // Route through runSyntheticTrigger (deterministic) instead of
        // runStrategist (LLM). Without { source: "intake-submit", card_type },
        // the LLM reflexively calls extract_budget_intent on the synthetic
        // "Set budget to $X..." string and loops a fresh budget card back —
        // making the just-submitted card look like it "stays active."
        onSendMessage?.(data.trigger_message, null, {
          source: "intake-submit",
          card_type: "budget_schedule",
        });
      }
    } catch (err) {
      console.error("[StrategistBudgetScheduleCard] submit failed:", err);
      setSubmitError(err.message || "save_failed");
    } finally {
      setSubmitting(false);
    }
  }, [isValid, submitting, submitted, conversationId, dailyCents, duration, isOngoing, period, effectiveStart, strategy, onSendMessage]);

  // Embedded mode renders just the form fields — no outer plum chrome, no
  // header, no Continue button (wizard owns those). Otherwise the full
  // standalone card with chrome.
  const outerClass = embedded
    ? "flex flex-col gap-4"
    : `mt-3 rounded-xl border overflow-hidden shadow-sm transition-opacity ${
        superseded ? "border-slate/15 bg-slate/5 opacity-60" : "border-plum/25 bg-plum/5"
      }`;

  return (
    <div className={outerClass}>
      {!embedded && (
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
      )}

      <div className={embedded ? "flex flex-col gap-4" : "px-4 py-3 flex flex-col gap-4"}>
        {/*
          Post-submit lock: pointer-events-none + opacity-60 freezes every
          descendant so inputs stop responding once the user clicks Continue.
          submitError + submitted footer stay outside this wrapper so the
          "Saved" confirmation remains visible.
        */}
        <div
          className={`flex flex-col gap-4 ${submitted ? "pointer-events-none opacity-60" : ""}`}
          aria-disabled={submitted || undefined}
        >
        {submitted && dailyCents != null && (
          <div className="flex items-start gap-1.5 text-[12px] text-emerald-700 leading-snug">
            <CheckCircleIcon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
            <span>
              Locked in {fmtMoney(dailyCents)}/day &middot; {isOngoing
                ? "ongoing (no end date)"
                : `${duration}d${totalCents != null ? ` · ${fmtMoney(totalCents)} max exposure` : ""}`}.
            </span>
          </div>
        )}

        {hasRecommendation && (
          <button
            type="button"
            onClick={applyRecommended}
            disabled={isLocked}
            className="self-start inline-flex items-center gap-1.5 text-[12px] font-medium text-plum border border-plum/30 bg-plum/5 hover:bg-plum/10 px-2.5 py-1 rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Use Blot&apos;s recommendation: {fmtMoney(recommendedDailyCents)}/day &times; {recommendedDurationDays}d
          </button>
        )}

        {/*
          Two-column grid. Left = Daily input + Start controls beneath.
          Right = How many days input + Ongoing checkbox beneath.
          Placing the two secondary controls (Ongoing + Start) at the same
          vertical level keeps the row balanced regardless of which is shown.
        */}
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-[12px] text-slate/60">Daily</label>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <span className="text-[14px] text-slate/40 pl-2.5 select-none">$</span>
              <input
                type="text"
                inputMode="numeric"
                value={dailyDollars}
                onChange={(e) => setDailyDollars(e.target.value.replace(/[^0-9]/g, ""))}
                placeholder="100"
                disabled={isLocked}
                className="flex-1 min-w-0 text-[14px] text-ink bg-transparent px-1.5 py-1.5 outline-none tabular-nums"
              />
              <span className="text-[12px] text-slate/40 pr-2.5 select-none whitespace-nowrap">/ day</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[12px] text-slate/60">Start:</span>
              <button
                type="button"
                onClick={() => setStartMode("today")}
                disabled={isLocked}
                className={`text-[12px] px-2 py-1 rounded-md border transition-colors disabled:opacity-50 ${startMode === "today" ? "border-plum bg-plum/10 text-ink" : "border-slate/20 bg-paper text-ink/70 hover:bg-slate/5"}`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setStartMode("scheduled")}
                disabled={isLocked}
                className={`text-[12px] px-2 py-1 rounded-md border transition-colors disabled:opacity-50 ${startMode === "scheduled" ? "border-plum bg-plum/10 text-ink" : "border-slate/20 bg-paper text-ink/70 hover:bg-slate/5"}`}
              >
                <CalendarIcon className="w-3 h-3 inline mr-0.5 -mt-0.5" /> Pick
              </button>
              {startMode === "scheduled" && (
                <input
                  type="date"
                  value={startDate}
                  min={todayIso()}
                  onChange={(e) => setStartDate(e.target.value)}
                  disabled={isLocked}
                  className="text-[12px] text-ink bg-paper border border-slate/20 rounded-md px-1.5 py-1 outline-none focus:ring-1 focus:ring-plum/30 min-w-0"
                />
              )}
            </div>
          </div>
          <div className="flex flex-col gap-1.5 min-w-0">
            <label className="text-[12px] text-slate/60">How many days</label>
            <div className={`flex items-center border rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30 ${isOngoing ? "border-slate/10 opacity-50" : "border-slate/20"}`}>
              <input
                type="text"
                inputMode="numeric"
                value={isOngoing ? "" : duration}
                onChange={(e) => { const v = parseInt(e.target.value.replace(/[^0-9]/g, ""), 10); setDuration(Number.isFinite(v) ? v : ""); }}
                placeholder={isOngoing ? "Ongoing" : ""}
                disabled={isLocked || kase === "deadline_locked" || isOngoing}
                className="flex-1 min-w-0 text-[14px] text-ink bg-transparent px-2.5 py-1.5 outline-none tabular-nums disabled:cursor-not-allowed"
              />
              <span className="text-[12px] text-slate/40 pr-2.5 select-none whitespace-nowrap">days</span>
            </div>
            <label className="flex items-center gap-1.5 text-[12px] text-ink/65 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isOngoing}
                onChange={(e) => setIsOngoing(e.target.checked)}
                disabled={isLocked}
                className="w-3.5 h-3.5 accent-plum cursor-pointer disabled:cursor-not-allowed"
              />
              Ongoing
            </label>
          </div>
        </div>

        {!embedded && (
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
        )}
        </div>

        {!embedded && submitError && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-red-200/60 bg-red-50/50">
            <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/75 leading-snug">Couldn&apos;t save: {submitError}. Try again.</p>
          </div>
        )}
        {!embedded && submitted && (
          <div className="flex items-center gap-1.5">
            <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
            <p className="text-[12px] text-ink/60">Saved. Continuing the plan…</p>
          </div>
        )}
      </div>
    </div>
  );
}
