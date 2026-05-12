"use client";

/**
 * Path C plan_review card — surfaces working_draft + blot_decisions for
 * last-minute review before the strategist commits propose_plan_document.
 *
 * No inline edit buttons. The user refines via chat ("change budget to $80")
 * → strategist update_* tools fire → re-render of this card on the next turn.
 *
 * Single action: "Propose plan" button sends a synthetic chat message the
 * strategist's intent classifier picks up as plan_action → commit_propose →
 * phase transitions to emit → propose_plan_document writes the row.
 *
 * Inputs:
 *   - workingDraft: full 3-layer draft from conversation.metadata.working_draft
 *   - contextSnapshot: brand_kit + shopify + meta from the same load (for product display)
 *   - onPropose(): callback to send the synthetic chat message
 *   - conversationId: needed for the audience-check button to bust cache
 *   - onSendMessage(text): used to nudge the strategist after a successful
 *     audience-check that flipped state to "ready"
 *   - disabled: true while a stream is in-flight
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ShoppingBagIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  ArrowTrendingUpIcon,
  XCircleIcon,
  ArrowRightIcon,
} from "@heroicons/react/24/outline";

const DELIVERY_LABELS = {
  ADVANTAGE_PLUS_SHOPPING: "Advantage+ Shopping (ASC)",
  MANUAL_CBO_ADVANTAGE_AUDIENCE: "Manual CBO + Advantage+ Audience",
  MANUAL_ABO_ADVANTAGE_AUDIENCE: "Manual ABO + Advantage+ Audience",
  MANUAL_CBO_PLAIN: "Manual CBO",
  MANUAL_ABO_PLAIN: "Manual ABO",
};

const dollars = (cents) => cents == null ? "—" : `$${(cents / 100).toFixed(2)}`;
const pct = (p) => p == null ? "—" : `${p}%`;

export default function StrategistReviewCard({ workingDraft, contextSnapshot, attention, onPropose, conversationId, onSendMessage, disabled }) {
  if (!workingDraft) return null;
  const ui = workingDraft.user_inputs || {};
  const bd = workingDraft.blot_decisions || {};
  const cs = contextSnapshot || {};
  const proposedPlan = bd.proposed_plan || null;
  const decisionContext = bd.decision_context || null;

  // Audience pending-check state.
  //
  // Two sources of truth:
  //   1. workingDraft.blot_decisions.audience_match_check — the server-side
  //      check from runStrategist's gather→plan transition (or the cron's
  //      flip notification, surfaced indirectly via the next turn).
  //   2. clickOverride — local state from a "Check audience" click. Wins
  //      over (1) until the next prop refresh because the user just took
  //      an action and expects to see its result.
  //
  // Old version stuffed the prop into useState on first render — became
  // stale the moment the cron flipped the audience server-side and the
  // user re-entered the conversation, leaving a Check button on a ready
  // audience. The derived-from-props pattern below fixes that.
  const propsState = bd.audience_match_check?.state || null;
  const propsMatchCount = bd.audience_match_check?.match_count ?? null;
  const [clickOverride, setClickOverride] = useState(null);
  const [checking, setChecking] = useState(false);
  const [lastError, setLastError] = useState(null);
  const justFlippedRef = useRef(false);

  // When props change (next chat turn after an audience flip), drop the
  // override so we re-show the canonical server state.
  useEffect(() => {
    setClickOverride(null);
    setLastError(null);
    justFlippedRef.current = false;
  }, [propsState, propsMatchCount]);

  const audienceState = clickOverride?.state ?? propsState;
  const audienceMatchCount = clickOverride?.matchCount ?? propsMatchCount;
  const audienceListId = ui.customer_list_choice && ui.customer_list_choice !== "cold_prospecting"
    ? ui.customer_list_choice
    : null;
  // Show the Check button only while the audience is actually matching.
  // Hide it on "ready" / "too_small" — there's nothing left to check.
  const showCheckButton = audienceListId && audienceState === "matching";

  const handleCheckAudience = useCallback(async () => {
    if (!audienceListId) return;
    setChecking(true);
    setLastError(null);
    try {
      const res = await fetch("/api/strategist/audience-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId, list_id: audienceListId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "check_failed");
      const flipped = data.state === "ready" && audienceState !== "ready";
      justFlippedRef.current = flipped;
      setClickOverride({ state: data.state, matchCount: data.match_count });
      // If the audience just became ready, nudge the strategist so it
      // surfaces the plan-update preview on its next turn. Phrased as a
      // neutral status update rather than first-person ("My audience…")
      // since this appears in chat history as if the user typed it.
      if (flipped && onSendMessage) {
        const matched = (data.match_count ?? 0).toLocaleString();
        onSendMessage(`Audience matching just finished (${matched} matched). Show me the updated plan.`);
      }
    } catch (err) {
      setLastError(err.message || "check_failed");
    } finally {
      setChecking(false);
    }
  }, [audienceListId, conversationId, onSendMessage, audienceState]);

  const product = cs.business?.products?.find((p) => p.id === ui.product_id_choice);
  // Per-product cascade — same as the strategist's resolver, kept in sync so
  // what the review card displays exactly matches what the break-even math
  // used. Account-level business AOV/margin are NOT read here (and aren't
  // sent in the review_card_data payload anymore). The chosen product's
  // economics are the only honest answer for a single-product campaign.
  let aov = null, aovSrc = "not set";
  if (ui.aov_override_cents != null) {
    aov = ui.aov_override_cents;
    aovSrc = "from your override";
  } else if (product?.aov_cents != null && product.aov_cents > 0) {
    aov = product.aov_cents;
    aovSrc = product.aov_source === "shopify_basket"
      ? "from your Shopify baskets"
      : product.aov_source === "user_manual"
        ? "you set on the pricing card"
        : "from this product";
  } else if (product?.price_cents != null && product.price_cents > 0) {
    aov = product.price_cents;
    aovSrc = "using product price as conservative AOV floor";
  }

  let margin = null, marginSrc = "not set";
  if (ui.margin_override_pct != null) {
    margin = ui.margin_override_pct;
    marginSrc = "from your override";
  } else if (product?.margin_pct != null && product.margin_pct > 0) {
    margin = product.margin_pct;
    marginSrc = "from this product";
  }
  const budget = ui.budget_intent;

  // Recommended plan summary, sourced first from LLM-articulated proposed_plan,
  // then from the v4 blot_decisions fields as a graceful fallback during the
  // refactor transition. Display fields:
  //   delivery_type — translated to a plain-English label
  //   optimization_event — first ad_set's optimization
  //   ad_set_count — number of ad_sets across all campaigns in the plan
  const primaryCampaign = proposedPlan?.campaigns?.[0] || null;
  const primaryAdSet = primaryCampaign?.ad_sets?.[0] || null;
  const adSetCount = (proposedPlan?.campaigns || []).reduce(
    (acc, c) => acc + (c.ad_sets?.length || 0),
    0,
  );
  const deliveryLabel = primaryCampaign?.delivery_type
    ? (DELIVERY_LABELS[primaryCampaign.delivery_type] || primaryCampaign.delivery_type)
    : "—";
  const optimizationEvent = primaryAdSet?.optimization_event || bd.optimization_event || "—";

  const blockers = attention?.blockers || [];
  const validationFailures = attention?.validation_failures || [];
  const warnings = attention?.warnings || [];
  const upgradePaths = attention?.upgrade_paths || [];
  const restraintReasons = attention?.restraint_reasons || [];
  const hasBlockers = attention?.has_blockers || blockers.length > 0;
  const proposeDisabled = disabled || hasBlockers;

  return (
    <div className="mt-3 rounded-xl border border-plum/25 bg-plum/5 shadow-sm overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-plum/15">
        <div>
          <p className="text-[14px] font-semibold text-ink">Plan ready for review</p>
          <p className="text-[12px] text-ink/60 mt-0.5">Refine anything by chatting. Click Propose to commit.</p>
        </div>
      </div>

      {blockers.length > 0 && (
        <BlockerBanner blockers={blockers} />
      )}
      {validationFailures.length > 0 && (
        <ValidationFailureBanner failures={validationFailures} />
      )}

      <div className="px-3 py-2 flex flex-col gap-1.5">
        <SectionLabel>Strategy</SectionLabel>
        <ReviewRow label="Plan type" value={deliveryLabel} note={proposedPlan?.hypothesis_bet || null} />
        <ReviewRow label="Target CPA" value={dollars(bd.target_cpa_cents)} note={bd.target_cpa_source ? `derived ${bd.target_cpa_source}` : null} />
        <ReviewRow label="Optimization" value={optimizationEvent} />
        <ReviewRow label="Ad sets" value={adSetCount > 0 ? `${adSetCount}` : (bd.ad_set_count ? `${bd.ad_set_count}` : "—")} note={bd.ads_per_ad_set ? `~${bd.ads_per_ad_set.prospecting || ""} ads/set` : null} />

        <SectionLabel className="mt-3">Inputs</SectionLabel>
        <ReviewRow label="Product" value={
          product ? (
            <ProductValue name={product.name} imageUrl={product.image_url} />
          ) : ui.product_id_choice ? `id ${ui.product_id_choice}` : "—"
        } />
        <ReviewRow label="AOV" value={dollars(aov)} note={aovSrc} />
        <ReviewRow label="Margin" value={pct(margin)} note={marginSrc} />
        <ReviewRow label="Budget" value={budget?.amount_cents ? `${dollars(budget.amount_cents)} / ${budget.period}` : "—"} note={budget?.duration_days ? `${budget.duration_days} days${budget.start_date ? ` from ${budget.start_date}` : ""}` : null} />
        <ReviewRow label="Geo" value={ui.geo_intent?.countries?.join(", ") || "US (default)"} note={ui.geo_intent?.regions?.length ? ui.geo_intent.regions.join(", ") : null} />
        <ReviewRow label="Pixel" value={ui.pixel_id_choice || cs.meta?.pixel_id || "—"} />
        <ReviewRow
          label="Customer list"
          value={
            ui.customer_list_choice === "cold_prospecting"
              ? "Cold prospecting (no audience)"
              : ui.customer_list_choice
                ? cs.meta?.audiences?.find((a) => a.id === ui.customer_list_choice)?.name || ui.customer_list_choice
                : "(none)"
          }
          extra={showCheckButton ? (
            <AudiencePendingCheck
              state={audienceState}
              matchCount={audienceMatchCount}
              checking={checking}
              lastError={lastError}
              justFlipped={justFlippedRef.current}
              onCheck={handleCheckAudience}
              disabled={disabled}
            />
          ) : null}
        />
        {ui.sub_niche_choice && (
          <ReviewRow label="Sub-niche" value={ui.sub_niche_choice} note="regulated industry" />
        )}

        {ui.notes?.length > 0 && (
          <>
            <SectionLabel className="mt-3">Your notes</SectionLabel>
            <ul className="px-3 py-1 list-disc list-inside text-[12.5px] text-ink/75 space-y-0.5">
              {ui.notes.slice(-3).map((n, i) => <li key={i}>{n}</li>)}
            </ul>
          </>
        )}
      </div>

      {warnings.length > 0 && <WarningsList warnings={warnings} />}
      {upgradePaths.length > 0 && <UpgradePathsSection upgradePaths={upgradePaths} onSendMessage={onSendMessage} />}
      {restraintReasons.length > 0 && <RestraintReasonsSection restraints={restraintReasons} />}
      {(proposedPlan?.decision_log?.length > 0 || decisionContext?.recommendation?.primary_path?.reasoning) && (
        <DecisionLogSection
          log={proposedPlan?.decision_log || []}
          primaryReasoning={decisionContext?.recommendation?.primary_path?.reasoning}
        />
      )}

      <div className="px-4 py-3 border-t border-plum/15 flex items-center justify-between gap-3">
        <p className="text-[11px] text-ink/55">
          {hasBlockers
            ? "Resolve the items flagged above before proposing this plan."
            : "Want changes? Tell me in chat — “change budget to $80” — and I’ll re-run the projection."}
        </p>
        <button
          type="button"
          onClick={onPropose}
          disabled={proposeDisabled}
          className="px-4 py-2 rounded-lg bg-plum text-white text-[13px] font-medium hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          title={hasBlockers ? "Clear blockers above first" : undefined}
        >
          Propose plan
        </button>
      </div>
    </div>
  );
}

function SectionLabel({ children, className = "" }) {
  return <p className={`px-3 text-[10px] font-semibold uppercase tracking-wide text-plum/70 ${className}`}>{children}</p>;
}

function ReviewRow({ label, value, note, extra }) {
  return (
    <div className="flex items-start gap-3 px-3 py-1.5 rounded-md hover:bg-plum/[0.04] transition-colors">
      <span className="text-[12px] text-ink/55 w-24 shrink-0 pt-0.5">{label}</span>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[13px] text-ink">{value}</span>
          {note && <span className="text-[11px] text-ink/45 italic">{note}</span>}
        </div>
        {extra}
      </div>
    </div>
  );
}

function AudiencePendingCheck({ state, matchCount, checking, lastError, justFlipped, onCheck, disabled }) {
  // After a successful flip from matching → ready, surface a clear success
  // message + a hint that the strategist will react on the next turn.
  if (justFlipped && state === "ready") {
    return (
      <div className="flex items-center gap-2 mt-1">
        <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
        <span className="text-[11.5px] text-ink/70 leading-snug">
          Just finished matching ({matchCount?.toLocaleString()} customers). Blot is updating your plan.
        </span>
      </div>
    );
  }
  // Steady state: still matching. Show "Check" button + last poll result.
  return (
    <div className="flex items-center gap-2 mt-1">
      <button
        type="button"
        onClick={onCheck}
        disabled={disabled || checking}
        className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md border border-plum/20 bg-paper text-[11.5px] font-medium text-plum hover:bg-plum/5 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        <ArrowPathIcon className={`w-3 h-3 ${checking ? "animate-spin" : ""}`} />
        {checking ? "Checking…" : "Check audience"}
      </button>
      <span className="inline-flex items-center gap-1 text-[11px] text-slate/55">
        <ClockIcon className="w-3 h-3" />
        {state === "ready"
          ? `Ready · ${matchCount?.toLocaleString()} matched`
          : state === "too_small"
            ? `Too small · ${matchCount ?? 0} matched`
            : "Meta is still matching…"}
      </span>
      {lastError && (
        <span className="text-[11px] text-red-700">Couldn&apos;t check: {lastError}</span>
      )}
    </div>
  );
}

function ProductValue({ name, imageUrl }) {
  return (
    <span className="flex items-center gap-2">
      {imageUrl ? (
        <img src={imageUrl} alt={name} className="w-6 h-6 rounded object-cover border border-plum/15" />
      ) : (
        <span className="w-6 h-6 rounded bg-plum/10 flex items-center justify-center border border-plum/15">
          <ShoppingBagIcon className="w-3.5 h-3.5 text-plum/50" />
        </span>
      )}
      <span className="text-[13px] text-ink">{name}</span>
    </span>
  );
}

function BlockerBanner({ blockers }) {
  return (
    <div className="px-4 py-3 bg-red-50 border-b border-red-200">
      <div className="flex items-start gap-2">
        <XCircleIcon className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-semibold text-red-900">
            {blockers.length === 1 ? "1 issue blocks this plan" : `${blockers.length} issues block this plan`}
          </p>
          <ul className="mt-1.5 space-y-1.5">
            {blockers.map((b, i) => (
              <li key={i} className="text-[12px] text-red-800">
                <span className="font-medium">{b.title}</span>
                {b.detail && <span className="text-red-700/80"> — {b.detail}</span>}
                {b.action_link && (
                  <a href={b.action_link} className="ml-1 underline font-medium hover:text-red-900">
                    {b.action_label || "Open"}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function ValidationFailureBanner({ failures }) {
  return (
    <div className="px-4 py-3 bg-amber-50 border-b border-amber-200">
      <div className="flex items-start gap-2">
        <ExclamationTriangleIcon className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0">
          <p className="text-[12px] font-semibold text-amber-900">Plan validation issue</p>
          <ul className="mt-1 space-y-1">
            {failures.map((f, i) => (
              <li key={i} className="text-[12px] text-amber-800">
                {f.detail}
                {f.path && <span className="text-amber-700/70 italic"> · {f.path}</span>}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function WarningsList({ warnings }) {
  return (
    <div className="px-3 py-2 border-t border-plum/10">
      <SectionLabel>Heads-up</SectionLabel>
      <ul className="px-3 py-1 space-y-1">
        {warnings.map((w, i) => (
          <li key={i} className="flex items-start gap-2 text-[12px] text-ink/80">
            <span className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
              w.severity === "critical" ? "bg-red-500" : w.severity === "warn" ? "bg-amber-500" : "bg-slate-400"
            }`} />
            <div className="flex-1 min-w-0">
              <span className="font-medium text-ink">{w.title}</span>
              {w.detail && <span className="text-ink/65"> — {w.detail}</span>}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UpgradePathsSection({ upgradePaths, onSendMessage }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-plum/10">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-plum/[0.04] transition-colors"
      >
        <span className="flex items-center gap-2">
          <ArrowTrendingUpIcon className="w-4 h-4 text-emerald-600" />
          <span className="text-[12.5px] font-semibold text-ink">Want better results?</span>
          <span className="text-[11px] text-ink/55">{upgradePaths.length} {upgradePaths.length === 1 ? "option" : "options"}</span>
        </span>
        {open ? <ChevronUpIcon className="w-4 h-4 text-ink/50" /> : <ChevronDownIcon className="w-4 h-4 text-ink/50" />}
      </button>
      {open && (
        <ul className="px-4 pb-3 space-y-2.5">
          {upgradePaths.map((u, i) => (
            <li key={i} className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
              <p className="text-[12.5px] font-medium text-ink">{u.change}</p>
              {u.unlocks && (
                <p className="text-[11.5px] text-emerald-800 mt-1">
                  <span className="font-medium">Unlocks:</span> {u.unlocks}
                </p>
              )}
              {u.why_it_matters && (
                <p className="text-[11.5px] text-ink/70 mt-1 leading-snug">{u.why_it_matters}</p>
              )}
              {u.cta && onSendMessage && (
                <button
                  type="button"
                  onClick={() => onSendMessage(`Tell me more about: ${u.change}`)}
                  className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-medium text-emerald-700 hover:text-emerald-900"
                >
                  Tell me more <ArrowRightIcon className="w-3 h-3" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function RestraintReasonsSection({ restraints }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-plum/10">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-plum/[0.04] transition-colors"
      >
        <span className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold text-ink">What we&rsquo;re explicitly not doing</span>
          <span className="text-[11px] text-ink/55">{restraints.length}</span>
        </span>
        {open ? <ChevronUpIcon className="w-4 h-4 text-ink/50" /> : <ChevronDownIcon className="w-4 h-4 text-ink/50" />}
      </button>
      {open && (
        <ul className="px-4 pb-3 space-y-2">
          {restraints.map((r, i) => (
            <li key={i} className="text-[12px] text-ink/75">
              <span className="font-medium text-ink">{r.not_doing}</span>
              {r.reason && <span className="text-ink/60"> — {r.reason}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DecisionLogSection({ log, primaryReasoning }) {
  const [open, setOpen] = useState(false);
  const total = (log?.length || 0) + (primaryReasoning ? 1 : 0);
  return (
    <div className="border-t border-plum/10">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-2.5 flex items-center justify-between text-left hover:bg-plum/[0.04] transition-colors"
      >
        <span className="flex items-center gap-2">
          <span className="text-[12.5px] font-semibold text-ink">Why this plan?</span>
          <span className="text-[11px] text-ink/55">{total}</span>
        </span>
        {open ? <ChevronUpIcon className="w-4 h-4 text-ink/50" /> : <ChevronDownIcon className="w-4 h-4 text-ink/50" />}
      </button>
      {open && (
        <div className="px-4 pb-3 space-y-2">
          {primaryReasoning && (
            <div className="text-[12px] text-ink/75 leading-snug bg-plum/5 rounded-md p-2.5">
              <span className="font-medium text-plum/90">Recommendation: </span>
              {primaryReasoning}
            </div>
          )}
          {log?.length > 0 && (
            <ul className="space-y-1.5">
              {log.map((entry, i) => (
                <li key={i} className="text-[12px] text-ink/75">
                  <span className="font-medium text-ink">{entry.key}</span>
                  {entry.choice && <span> → {entry.choice}</span>}
                  {entry.reason && <span className="text-ink/60"> — {entry.reason}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
