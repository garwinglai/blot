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
import MetaCustomAudienceTosModal from "@/components/features/settings/AudiencesSection/MetaCustomAudienceTosModal";
import IntakeFooter from "./IntakeFooter";

/**
 * Intake audience step — chooser, not a builder.
 *
 * The user picks from audiences they've already built in
 * Settings → Audiences. Building / uploading / Shopify-syncing all happens
 * in that panel; this step never creates or modifies an audience. It only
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
  // "Save as my default" — when checked, intake-submit mirrors the audience
  // pick (or cold-prospecting skip) into business_profiles.campaign_defaults.audience
  // with behavior="use_default" so future conversations skip this card.
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  // An audience is "usable" only when Meta currently recognizes it AND the
  // audience IDs are populated. Status is the LIVE signal — `pending_meta`
  // means a recent push failed (TOS revoked, Meta disconnected, etc.) even
  // if audience IDs from a prior successful push are still on the row.
  // The plan would push with stale IDs against an audience Meta no longer
  // honors, so we gate on status too.
  const isSelectable = useCallback(
    (list) =>
      !!list?.past_customers_audience_id &&
      list?.status !== "pending_meta" &&
      list?.status !== "failed",
    [],
  );

  // Re-seed the selection if the user navigates back into the step after
  // adding an audience in the panel — the new list lands in `lists` via
  // SWR mutation, but selectedId stays whatever they previously picked.
  useEffect(() => {
    if (previousData?.listId && !selectedId) setSelectedId(previousData.listId);
  }, [previousData?.listId, selectedId]);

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
    openPanel("audiences");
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
    // `label` is what IntakeConfirmCard renders in the review row, so it
    // needs to be human-readable. Append match count when present so the
    // user can see the audience's strength at a glance.
    const baseName = picked.name || "Untitled list";
    const matchCount = picked.meta_match_count || 0;
    const label = matchCount > 0
      ? `${baseName} · ${matchCount.toLocaleString()} matched`
      : baseName;
    onSelect?.({
      listId: picked.id,
      label,
      status: picked.status,
      source: picked.source,
      name: picked.name,
      rowCount: picked.row_count,
      audienceId: picked.meta_audience_id || null,
      matchCount: picked.meta_match_count || null,
      viability: picked.meta_viability || null,
      past_customers_audience_id: picked.past_customers_audience_id || null,
      value_based_audience_id: picked.value_based_audience_id || null,
      lookalike_audience_id: picked.lookalike_audience_id || null,
      lookalike_source: picked.lookalike_source || null,
      lookalike_countries: picked.lookalike_countries || [],
      save_as_default: saveAsDefault,
    });
  }, [selectedId, lists, onSelect, saveAsDefault]);

  const hasLists = lists.length > 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-ink">Audiences</p>
        {hasLists && (
          <button
            type="button"
            onClick={openAudiencesPanel}
            disabled={disabled}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-ink/25 bg-transparent text-ink text-[12px] font-medium hover:bg-ink/5 hover:border-ink/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
              const selectable = isSelectable(list);
              return (
                <AudienceRow
                  key={list.id}
                  list={list}
                  isSelected={isSelected}
                  selectable={selectable}
                  onSelect={() => selectable && setSelectedId(list.id)}
                  disabled={disabled}
                />
              );
            })}
          </div>
        </>
      )}

      <label className="flex items-start gap-2 cursor-pointer pt-1">
        <input
          type="checkbox"
          checked={saveAsDefault}
          onChange={(e) => setSaveAsDefault(e.target.checked)}
          disabled={disabled}
          className="mt-0.5 w-3.5 h-3.5 rounded border-slate/30 text-plum focus:ring-plum/30"
        />
        <span className="text-[12px] text-ink/65 leading-snug">
          Save as my default for future campaigns. Blot will use this audience{selectedId ? "" : " choice (cold prospecting)"} automatically next time without asking.
        </span>
      </label>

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
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink text-white text-[12px] font-medium hover:bg-ink/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <PlusIcon className="w-3.5 h-3.5" />
        Add audience
        <ArrowTopRightOnSquareIcon className="w-3 h-3" />
      </button>
    </div>
  );
}

function AudienceRow({ list, isSelected, selectable = true, onSelect, disabled }) {
  const { name, source, row_count: rowCount, status, meta_match_count: matchCount } = list;

  const sourceLabel = source === "shopify" ? "Shopify" : source === "csv" ? "CSV" : "Custom";
  const statusBadge = renderStatusBadge(status, matchCount);
  const isDisabled = disabled || !selectable;
  const tooltip = !selectable
    ? "This audience is paused. Accept Meta's Custom Audience Terms to enable it."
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
            ? "border-ink bg-ink/5"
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
          {matchCount > 0 ? ` · ${matchCount.toLocaleString()} matched` : ""}
        </p>
      </div>
      {isSelected && selectable && (
        <div className="w-5 h-5 rounded-full bg-ink flex items-center justify-center shrink-0">
          <svg className="w-3 h-3 text-paper" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>
      )}
    </button>
  );
}

function renderStatusBadge(status, matchCount) {
  if (status === "uploaded" && matchCount > 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200/60 rounded-full px-1.5 py-0.5">
        <CheckCircleIcon className="w-2.5 h-2.5" /> Ready
      </span>
    );
  }
  if (status === "uploading" || status === "uploaded") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-slate/60 bg-slate/10 rounded-full px-1.5 py-0.5">
        <ClockIcon className="w-2.5 h-2.5" /> Matching
      </span>
    );
  }
  if (status === "pending_meta") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 bg-amber-50 border border-amber-200/60 rounded-full px-1.5 py-0.5">
        <ExclamationTriangleIcon className="w-2.5 h-2.5" /> Paused
      </span>
    );
  }
  return null;
}
