"use client";

import { useState, useCallback, useEffect } from "react";
import {
  ArrowTopRightOnSquareIcon,
  PlusIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  ClockIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import MetaCustomAudienceTosModal from "@/components/features/settings/DefaultsSection/MetaCustomAudienceTosModal";
import IntakeFooter from "./IntakeFooter";
import { classifyAudienceState } from "@/lib/audiences/state";

/**
 * Intake audience step — chooser, not a builder.
 *
 * The user picks from audiences they've already built in
 * Settings → Defaults → Audience. Building / uploading / Shopify-syncing all
 * happens in that panel; this step never creates or modifies an audience. It only
 * surfaces existing ones, opens the panel for new ones, and (Phase 4) flags
 * any audiences stuck on Meta TOS so the user can unblock them.
 *
 * Output shape matches what bulkIntakeController + prefillPlanFields read:
 * the picked list's full row from /api/customer-lists, or { skipped: true }
 * when the user opts out.
 */
export default function IntakeCustomerListCard({
  previousData, onSelect, onSkip, onPrev, onChatAbout, disabled,
}) {
  const { openPanel } = useWorkspace();
  const { lists, loading, error, refresh: refreshLists } = useCustomerLists(true);
  const { integrations, refetch: refetchIntegrations } = useIntegrations();
  const metaIntegration = integrations?.find(
    (i) => i.platform === "meta" && i.is_active && i.ad_account_id,
  );
  const tosAccepted = !!metaIntegration?.metadata?.custom_audience_tos_accepted_at;
  const adAccountId = metaIntegration?.ad_account_id || null;
  const pendingMetaLists = lists.filter((l) => l.status === "pending_meta");
  const showTosBanner = pendingMetaLists.length > 0 && !tosAccepted;

  const [selectedId, setSelectedId] = useState(previousData?.listId || null);
  const [tosModalOpen, setTosModalOpen] = useState(false);
  const [tosModalError, setTosModalError] = useState(null);
  const [retrying, setRetrying] = useState(false);
  // Once the user touches a row (select OR deselect), stop auto-pre-selecting.
  // Without this, deselecting would snap back because the auto-pre-select
  // useEffect would re-pick the most recent audience.
  const [userInteracted, setUserInteracted] = useState(false);
  // "Save as my default" — when checked, intake-submit mirrors the audience
  // pick (or cold-prospecting skip) into business_profiles.campaign_defaults.audience
  // with behavior="use_default" so future conversations skip this card.
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  // Classify each audience into a render state. Drives both selectability
  // and the badge / explanation shown on the row.
  //
  //   ready      — Meta finished matching, ≥100 matched customers (Meta's
  //                hard minimum for CA delivery + lookalike build). Selectable.
  //   matching   — Still being processed by Meta. We don't know the match
  //                count yet. Selectable so the user's intent is captured;
  //                plan-generation step re-polls Meta to confirm before
  //                using the audience for real. UI labels as "Matching…".
  //   too_small  — Match count under 100 — Meta won't deliver to it AND
  //                won't build a lookalike from it. Functionally dead.
  //                Shown disabled with the actual counts so the user
  //                understands what happened.
  //   tos_pending — Meta TOS not accepted; CA pending push.
  //   failed     — Meta push failed.
  //   unknown    — Defensive fallback.
  // Wraps the shared classifier; useCallback identity is what the downstream
  // useEffects depend on, not the function body.
  const classifyState = useCallback((list) => classifyAudienceState(list), []);

  const isSelectable = useCallback((list) => {
    const s = classifyState(list);
    return s === "ready" || s === "matching";
  }, [classifyState]);

  // Re-seed the selection if the user navigates back into the step after
  // adding an audience in the panel — the new list lands in `lists` via
  // SWR mutation, but selectedId stays whatever they previously picked.
  useEffect(() => {
    if (previousData?.listId && !selectedId) setSelectedId(previousData.listId);
  }, [previousData?.listId, selectedId]);

  // Pre-select the most recently created selectable audience when the user
  // hasn't picked anything yet AND no previousData was passed AND they
  // haven't touched the selection. This nudges toward "use what you just
  // uploaded" without locking them in — once they click (select OR deselect)
  // we stop auto-picking so the deselect actually sticks.
  useEffect(() => {
    if (selectedId || previousData?.listId || userInteracted) return;
    const candidates = lists
      .filter((l) => isSelectable(l))
      .sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
    if (candidates.length > 0) setSelectedId(candidates[0].id);
  }, [lists, selectedId, previousData?.listId, isSelectable, userInteracted]);

  // Toggle selection — clicking the already-selected row deselects it,
  // letting the user opt out of even an auto-pre-selected audience.
  const toggleSelection = useCallback((listId) => {
    setUserInteracted(true);
    setSelectedId((curr) => (curr === listId ? null : listId));
  }, []);

  // Clear the current selection if its row becomes non-selectable (e.g. the
  // user navigated back and the row's status flipped to pending_meta in the
  // background, or they deleted+re-uploaded). Avoids submitting a stale,
  // unusable audience.
  useEffect(() => {
    if (!selectedId) return;
    const picked = lists.find((l) => l.id === selectedId);
    if (picked && !isSelectable(picked)) setSelectedId(null);
  }, [selectedId, lists, isSelectable]);

  const openAudiencesPanel = useCallback(() => {
    openPanel("defaults", { section: "audience" });
  }, [openPanel]);

  // After TOS acceptance, retry the push for any pending_meta lists. Each
  // list's hashed_rows are cached in customer_lists, so /resync replays
  // the upload without re-fetching customers from Shopify.
  //
  // Returns { error } when Meta still rejects the push (user clicked "I've
  // accepted" without actually completing acceptance on Facebook). The
  // server already reverted the TOS flag in that case. The modal awaits
  // this return value and keeps itself open with the error banner so the
  // user can retry without losing context.
  const handleTosAccepted = useCallback(async () => {
    await refetchIntegrations?.();
    if (pendingMetaLists.length === 0) return { success: true };
    setRetrying(true);
    let stillPending = false;
    try {
      const results = await Promise.all(
        pendingMetaLists.map((l) =>
          fetch(`/api/customer-lists/${l.id}/resync`, { method: "POST" })
            .then((r) => r.json().catch(() => ({})))
            .catch(() => ({})),
        ),
      );
      stillPending = results.some((r) => r?.code === "meta_tos_not_accepted");
      await refreshLists();
    } finally {
      setRetrying(false);
    }
    if (stillPending) {
      return {
        error: "Meta still isn't recognizing your acceptance. Open the link, complete every step on Facebook, then click I've accepted again.",
      };
    }
    return { success: true };
  }, [refetchIntegrations, refreshLists, pendingMetaLists]);

  const handleContinue = useCallback(() => {
    if (!selectedId) return;
    const picked = lists.find((l) => l.id === selectedId);
    if (!picked) return;
    // `label` is what IntakeConfirmCard renders in the review row.
    // When Meta hides the count under its privacy floor, we say "Matched"
    // without a number — never invent one. When the count is real, surface it.
    const baseName = picked.name || "Untitled list";
    const isFloor = picked.meta_match_count_is_floor === true;
    const matchCount = isFloor ? null : (picked.meta_match_count ?? null);
    const label = isFloor
      ? `${baseName} · Matched`
      : (matchCount != null && matchCount > 0)
        ? `${baseName} · ${matchCount.toLocaleString()} matched`
        : baseName;
    // Suppress save_as_default when the selected audience is still matching.
    // The UI disables the checkbox in that case but the underlying state may
    // still be true if the user ticked it before selecting a matching row.
    // Letting it leak through would write a default that the seed-time
    // validator (runStrategist) would then have to reject — cleaner to gate
    // here at the source.
    const effectiveSaveAsDefault = saveAsDefault && classifyState(picked) !== "matching";
    onSelect?.({
      listId: picked.id,
      label,
      status: picked.status,
      source: picked.source,
      name: picked.name,
      rowCount: picked.row_count,
      audienceId: picked.meta_audience_id || null,
      matchCount,
      matchCountIsFloor: isFloor,
      viability: picked.meta_viability || null,
      past_customers_audience_id: picked.past_customers_audience_id || null,
      value_based_audience_id: picked.value_based_audience_id || null,
      lookalike_audience_id: picked.lookalike_audience_id || null,
      lookalike_source: picked.lookalike_source || null,
      lookalike_countries: picked.lookalike_countries || [],
      save_as_default: effectiveSaveAsDefault,
    });
  }, [selectedId, lists, onSelect, saveAsDefault, classifyState]);

  const hasLists = lists.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-ink">Select an audience (optional)</p>
        {hasLists && (
          <button
            type="button"
            onClick={openAudiencesPanel}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-ink/25 bg-transparent text-ink text-[12px] font-medium hover:bg-coal/5 hover:border-ink/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            Add audience
            <ArrowTopRightOnSquareIcon className="w-3 h-3" />
          </button>
        )}
      </div>

      {showTosBanner && (
        <div className="flex items-start gap-2.5 px-3 py-2.5 rounded-md border border-amber-200/70 bg-amber-50/60">
          <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[12px] text-ink/80 leading-snug">
              {pendingMetaLists.length === 1
                ? "1 audience is paused — accept Meta's Custom Audience Terms to use it."
                : `${pendingMetaLists.length} audiences are paused — accept Meta's Custom Audience Terms to use them.`}
            </p>
            <button
              type="button"
              onClick={() => { setTosModalError(null); setTosModalOpen(true); }}
              disabled={disabled || retrying}
              className="mt-1.5 inline-flex items-center gap-1 text-[12px] font-medium text-ink hover:text-ink/80 transition-colors disabled:opacity-50"
            >
              {retrying ? "Retrying…" : "Accept terms"}
            </button>
          </div>
        </div>
      )}

      {loading && !hasLists ? (
        <div className="py-6 text-center text-[13px] text-slate/50">Loading…</div>
      ) : error ? (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-md border border-red-200/60 bg-red-50/50">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error}</p>
        </div>
      ) : !hasLists ? (
        <EmptyState onAdd={openAudiencesPanel} disabled={disabled} />
      ) : (
        <>
          <div className="space-y-1.5 max-h-[280px] overflow-y-auto">
            {lists.map((list) => {
              const isSelected = list.id === selectedId;
              const state = classifyState(list);
              const selectable = state === "ready" || state === "matching";
              return (
                <AudienceRow
                  key={list.id}
                  list={list}
                  state={state}
                  isSelected={isSelected}
                  selectable={selectable}
                  onSelect={() => selectable && toggleSelection(list.id)}
                  disabled={disabled}
                />
              );
            })}
          </div>
        </>
      )}

      {/* Disable "Save as default" when the selected audience is still
          matching. Saving a matching audience as default risks a permanently
          broken default: if Meta later classifies it too_small or the match
          fails, future conversations seed a dead audience id and skip the
          card silently. User can save-as-default for ready audiences or
          cold-prospecting skips — both are stable states. */}
      {(() => {
        const selected = selectedId ? lists.find((l) => l.id === selectedId) : null;
        const selectedState = selected ? classifyState(selected) : null;
        const saveDisabled = disabled || selectedState === "matching";
        const saveTooltip = selectedState === "matching"
          ? "You can save this as default once Meta finishes matching the audience."
          : undefined;
        return (
          <label
            className={`flex items-start gap-2 pt-1 ${saveDisabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}`}
            title={saveTooltip}
          >
            <input
              type="checkbox"
              checked={saveAsDefault && !saveDisabled}
              onChange={(e) => setSaveAsDefault(e.target.checked)}
              disabled={saveDisabled}
              className="mt-0.5 w-3.5 h-3.5 rounded border-slate/30 text-plum focus:ring-plum/30"
            />
            <span className="text-[12px] leading-snug">
              <span className="text-ink/80">Save as default</span>
              {selectedState === "matching" ? (
                <span className="text-ink/45"> · Available once matching finishes</span>
              ) : (
                <span className="text-ink/45"> · Can edit in settings</span>
              )}
            </span>
          </label>
        );
      })()}

      {/* Primary button morphs based on selection: it's "Skip for now" when
          nothing is picked (the natural action) and "Continue" once an
          audience is selected. Avoids the dual-button footer that used to
          surface both choices simultaneously. */}
      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={selectedId ? handleContinue : () => onSkip?.({ save_as_default: saveAsDefault })}
        continueLabel={selectedId ? "Continue" : "Skip for now"}
        disabled={disabled}
      />

      <MetaCustomAudienceTosModal
        open={tosModalOpen}
        onClose={() => { setTosModalOpen(false); setTosModalError(null); }}
        adAccountId={adAccountId}
        onAccepted={handleTosAccepted}
        errorMessage={tosModalError}
      />
    </div>
  );
}

function EmptyState({ onAdd, disabled }) {
  return (
    <div className="flex flex-col items-start gap-2 px-3 py-4 rounded-lg border border-dashed border-slate/25 bg-slate/3">
      <p className="text-[13px] text-ink/70 leading-snug">
        No customer audiences yet. Add one to enable better targeting and
        skip past purchasers.
      </p>
      <button
        type="button"
        onClick={onAdd}
        disabled={disabled}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-white text-[12px] font-medium hover:bg-coal/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <PlusIcon className="w-3.5 h-3.5" />
        Add audience
        <ArrowTopRightOnSquareIcon className="w-3 h-3" />
      </button>
    </div>
  );
}

function AudienceRow({ list, state, isSelected, selectable = true, onSelect, disabled }) {
  const { name, source, row_count: rowCount, meta_match_count: rawMatchCount } = list;
  // Privacy-floor flag is the authoritative signal from Meta: when true, the
  // exact count is hidden (Meta returned 1000/1000). We never surface a
  // number in that case — saying "1,000 matched" when it could be 50 lies
  // to the user. Falls back to the legacy "match_count > row_count" proxy
  // only for pre-migration rows where the flag isn't set yet.
  const isFloor = list.meta_match_count_is_floor === true
    || (list.meta_match_count_is_floor == null
        && rawMatchCount != null
        && rowCount != null
        && rawMatchCount > rowCount);
  const matchCount = isFloor ? null : rawMatchCount;

  const sourceLabel = source === "shopify" ? "Shopify" : source === "csv" ? "CSV" : "Custom";
  const statusBadge = renderStatusBadge(state, matchCount, isFloor);
  const isDisabled = disabled || !selectable;
  const tooltip = state === "tos_pending"
    ? "Paused — accept Meta's Custom Audience Terms to enable."
    : state === "too_small"
      ? "Too small — Meta classified this audience as not deliverable. Upload a bigger list to use it."
      : state === "failed"
        ? "Upload failed — try resyncing in the Audiences panel."
        : undefined;

  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={isDisabled}
      title={tooltip}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg border text-left transition-colors
        ${!selectable
          ? "border-slate/15 bg-slate/3 opacity-60 cursor-not-allowed"
          : isSelected
            ? "border-ink bg-coal/5"
            : "border-slate/15 hover:border-slate/30 hover:bg-slate/3"
        }
        ${disabled ? "disabled:opacity-50" : ""}
      `}
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="text-[13px] font-medium text-ink truncate">{name || "Untitled list"}</p>
          {statusBadge}
        </div>
        <p className="text-[11px] text-slate/55 mt-0.5">
          {sourceLabel} · {rowCount?.toLocaleString() || 0} customers
          {matchCount != null && matchCount > 0 ? ` · ${matchCount.toLocaleString()} matched` : ""}
          {isFloor && state === "ready" ? " · Matched (Meta hides exact count under 1,000)" : ""}
          {state === "matching" ? " · Matching with Meta…" : ""}
          {state === "too_small" ? " · Meta won't deliver to this audience" : ""}
        </p>
      </div>
      {isSelected && selectable && (
        <div className="w-5 h-5 rounded-full bg-coal flex items-center justify-center shrink-0">
          <svg className="w-3 h-3 text-cream" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>
      )}
    </button>
  );
}

function renderStatusBadge(state, matchCount, isFloor) {
  if (state === "ready") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200/60 rounded-full px-1.5 py-0.5">
        <CheckCircleIcon className="w-2.5 h-2.5" /> Ready
        {!isFloor && matchCount != null && matchCount > 0 ? ` · ${matchCount.toLocaleString()}` : ""}
      </span>
    );
  }
  if (state === "matching") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-slate/60 bg-slate/10 rounded-full px-1.5 py-0.5">
        <ClockIcon className="w-2.5 h-2.5" /> Meta is matching…
      </span>
    );
  }
  if (state === "too_small") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 border border-amber-200/60 rounded-full px-1.5 py-0.5">
        <ExclamationTriangleIcon className="w-2.5 h-2.5" /> Too small
      </span>
    );
  }
  if (state === "tos_pending") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 border border-amber-200/60 rounded-full px-1.5 py-0.5">
        <ExclamationTriangleIcon className="w-2.5 h-2.5" /> Paused
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-red-700 bg-red-50 border border-red-200/60 rounded-full px-1.5 py-0.5">
        <ExclamationTriangleIcon className="w-2.5 h-2.5" /> Failed
      </span>
    );
  }
  return null;
}
