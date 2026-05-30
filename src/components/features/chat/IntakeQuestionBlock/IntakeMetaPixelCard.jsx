"use client";

import { useState, useEffect, useCallback } from "react";
import { ExclamationTriangleIcon, CheckCircleIcon, ArrowPathIcon, LinkIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import { useMetaPixels } from "@/hooks/integrations/useMetaPixels";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import AdAccountSelectorModal from "@/components/features/settings/IntegrationsSection/AdAccountSelectorModal";
import IntegrationSetupModal from "@/components/features/settings/IntegrationsSection/IntegrationSetupModal";
import { INTEGRATIONS } from "@/data/integrations";

/**
 * Pixel selection step. Shows after Objective when the user picks Sales.
 * Pixel is load-bearing for Sales — without one, the plan cascades to
 * LINK_CLICK optimization (documented in buildSalesPlan). Surfacing this
 * inline (instead of post-generation) lets the user connect Meta + pick a
 * pixel BEFORE plan math runs, avoiding stale-plan regeneration.
 *
 * Five paths (Meta connection itself happens in /settings via Embedded Signup):
 *   1. No Meta integration            → "Connect Meta" button opens settings panel; intake live-refreshes via `meta-pixels-updated` event
 *   2. Meta connected, needs_account_selection → <AdAccountSelectorModal> (shared with settings)
 *   3. Meta connected, setup_required + no ad accounts → <IntegrationSetupModal> (shared with settings)
 *   4. Meta connected, no pixels on ad account → Events Manager link + refresh
 *   5. Meta connected, ≥1 pixels      → radio list, default pre-selected if saved
 *
 * Persistence: selection POSTs to /api/integrations/meta/select-pixel, which
 * writes user_integrations.metadata.pixel_id. Future Sales intakes see the
 * saved pixel pre-selected but the step still renders — users can pick a
 * different pixel per campaign without losing the default.
 */
export default function IntakeMetaPixelCard({
  previousData,
  onSelect,
  onSkip,
  onPrev,
  onChatAbout,
  disabled,
}) {
  const { integrations, refetch } = useIntegrations();
  const { openPanel } = useWorkspace();
  // Widen detection: any active Meta row counts as "connected" — the ad-account
  // sub-states are handled as inline sub-panels below. Filtering on ad_account_id
  // here would loop multi-account users back into Connect Meta forever.
  const metaIntegration = integrations?.find(
    (i) => i.platform === "meta" && i.is_active,
  );
  const metaMetadata = metaIntegration?.metadata || {};
  // The callback stores the list as `ad_accounts`; `/select-accounts` stores it
  // as `all_available_accounts`. Read whichever is present.
  const adAccounts = metaMetadata.ad_accounts || metaMetadata.all_available_accounts || [];
  // Precedence matters: if Meta returned multiple ad accounts pending selection,
  // that's the user's next action — NOT the Events Manager setup modal. The
  // callback sets BOTH setup_required=true AND needs_account_selection=true in
  // the multi-account case (see callback/route.js line 93), so we have to guard
  // setupRequired explicitly against adAccounts.length > 0.
  const needsAccountSelection = !!metaMetadata.needs_account_selection && adAccounts.length > 0;
  const setupRequired =
    !!metaMetadata.setup_required &&
    !metaIntegration?.ad_account_id &&
    adAccounts.length === 0;
  const hasAdAccount = !!metaIntegration?.ad_account_id && !needsAccountSelection && !setupRequired;
  const savedPixelId = hasAdAccount ? metaMetadata.pixel_id || null : null;

  // Pixel list is fetched + cached via SWR. The same hook is called eagerly
  // in IntakeQuestionBlock so the list is warm by the time this step renders;
  // navigating back/forward across steps reads from cache, not the network.
  // Disabled until the user has a selected ad account.
  const { pixels, loading, error: pixelsError, refresh: refreshPixels } = useMetaPixels(hasAdAccount);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [selectedId, setSelectedId] = useState(previousData?.id || savedPixelId || null);
  // Once the user touches a row (select OR de-select), we stop auto-seeding
  // from the saved default — otherwise clicking to de-select would snap back.
  const [userInteracted, setUserInteracted] = useState(false);
  // "Save as my default" — when checked, intake-submit mirrors the pixel id
  // into business_profiles.campaign_defaults.pixel with behavior="use_default"
  // so future conversations skip this card. Default unchecked = apply once.
  const [saveAsDefault, setSaveAsDefault] = useState(false);
  // Sub-flow modals — same components /settings uses so the experience is
  // identical whether a user connects Meta from Settings or from intake.
  const [showAccountSelector, setShowAccountSelector] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);

  // Surface SWR-level fetch errors via the same banner as save errors.
  useEffect(() => {
    if (pixelsError) setError(pixelsError);
  }, [pixelsError]);

  const loadPixels = useCallback(() => {
    setError(null);
    refreshPixels();
  }, [refreshPixels]);

  // Auto-open the account selector when the integration comes back with
  // multiple ad accounts pending selection. Same trigger /settings uses.
  useEffect(() => {
    if (needsAccountSelection && adAccounts.length > 0 && !showAccountSelector) {
      setShowAccountSelector(true);
    }
  }, [needsAccountSelection, adAccounts.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Auto-open the Events Manager setup modal when Meta has no ad accounts.
  useEffect(() => {
    if (setupRequired && !showSetupModal) {
      setShowSetupModal(true);
    }
  }, [setupRequired]); // eslint-disable-line react-hooks/exhaustive-deps

  // If the saved default changes (e.g. user connected Meta mid-step), align
  // the radio — but NEVER overwrite an explicit previous answer from this flow
  // OR an explicit user interaction (including de-selection) on this step.
  useEffect(() => {
    if (previousData?.id) return;
    if (userInteracted) return;
    if (savedPixelId && !selectedId) setSelectedId(savedPixelId);
  }, [savedPixelId, previousData?.id, selectedId, userInteracted]);

  // Connection itself lives in /settings — Embedded Signup is the single
  // source of truth. We just open the panel and listen for the
  // `meta-pixels-updated` event that useIntegrationActions dispatches after
  // a successful connection, then live-refresh the integration data so the
  // pixel list shows up without the user navigating back.
  const openSettingsToConnect = useCallback(() => {
    setError(null);
    openPanel("settings", { tab: "integrations" });
  }, [openPanel]);

  useEffect(() => {
    const onConnected = async () => {
      await refetch(undefined, { revalidate: true });
      // Reconnecting / switching ad accounts can change the available pixels,
      // so invalidate the cached list and refetch.
      await refreshPixels();
    };
    window.addEventListener("meta-pixels-updated", onConnected);
    return () => window.removeEventListener("meta-pixels-updated", onConnected);
  }, [refetch, refreshPixels]);

  // Confirm + save. Persists selection to user_integrations.metadata.pixel_id
  // via the same endpoint settings uses — one source of truth for the user's
  // default pixel. Fast-path: if user confirms the already-saved default, skip
  // the round-trip entirely (BM sharing already ran on first selection).
  const handleContinue = useCallback(async () => {
    if (!selectedId) return;
    const picked = pixels.find((p) => p.id === selectedId);
    if (!picked) {
      setError("Pick a pixel to continue.");
      return;
    }
    if (selectedId === savedPixelId) {
      onSelect?.({ id: picked.id, name: picked.name, save_as_default: saveAsDefault });
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/meta/select-pixel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixelId: selectedId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Couldn't save pixel. Try again.");
        return;
      }
      await refetch();
      onSelect?.({ id: picked.id, name: picked.name, save_as_default: saveAsDefault });
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setSaving(false);
    }
  }, [selectedId, pixels, savedPixelId, onSelect, refetch, saveAsDefault]);

  // Toggle pixel selection — clicking the already-selected row de-selects it,
  // which flips the footer from Continue to Skip (link-click fallback).
  const togglePixel = useCallback((id) => {
    setUserInteracted(true);
    setSelectedId((curr) => (curr === id ? null : id));
  }, []);

  // Single footer action: Continue when a pixel is picked, Skip when nothing
  // is picked. One button, one decision — no competing CTAs.
  const handlePrimary = useCallback(() => {
    if (selectedId) return handleContinue();
    onSkip?.();
  }, [selectedId, handleContinue, onSkip]);

  // ── Render path selection ────────────────────────────────────────────────

  const handleAccountSelectorClosed = useCallback(async () => {
    setShowAccountSelector(false);
    await refetch(undefined, { revalidate: true });
  }, [refetch]);

  const handleSetupClosed = useCallback(() => {
    setShowSetupModal(false);
  }, []);

  const handleSetupRefresh = useCallback(async () => {
    await refetch(undefined, { revalidate: true });
  }, [refetch]);

  return (
    <div className="space-y-3">
      {!metaIntegration ? (
        <ConnectMetaPanel onConnect={openSettingsToConnect} />
      ) : needsAccountSelection ? (
        <AccountSelectionPanel
          accountsCount={adAccounts.length}
          onOpen={() => setShowAccountSelector(true)}
        />
      ) : setupRequired ? (
        <SetupRequiredPanel onOpen={() => setShowSetupModal(true)} />
      ) : loading && pixels.length === 0 ? (
        <p className="text-[12px] text-slate/60 py-3 text-center">Loading pixels…</p>
      ) : pixels.length === 0 ? (
        <NoPixelsPanel onRefresh={loadPixels} loading={loading} />
      ) : (
        <PixelList
          pixels={pixels}
          selectedId={selectedId}
          savedPixelId={savedPixelId}
          onSelect={togglePixel}
          onRefresh={loadPixels}
          loading={loading}
        />
      )}

      {error && (
        <div className="flex items-start gap-2 px-3 py-2.5 rounded-md border border-red-200/60 bg-red-50/50">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error}</p>
        </div>
      )}

      {selectedId && pixels.length > 0 && (
        <label className="flex items-start gap-2 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={saveAsDefault}
            onChange={(e) => setSaveAsDefault(e.target.checked)}
            disabled={disabled || saving}
            className="mt-0.5 w-3.5 h-3.5 rounded border-slate/30 text-plum focus:ring-plum/30"
          />
          <span className="text-[12px] leading-snug">
            <span className="text-ink/80">Save as default</span>
            <span className="text-ink/45"> · Can edit in settings</span>
          </span>
        </label>
      )}

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handlePrimary}
        continueLabel={saving ? "Saving…" : loading ? "Loading…" : selectedId ? "Continue" : "Skip"}
        continueDisabled={saving || loading}
        disabled={disabled}
      />

      {/* Shared modals — same components /settings uses. They self-close via
          onSelect / onClose callbacks. */}
      {showAccountSelector && (
        // Intake flow: omit onGoToCampaigns so the modal only offers
        // "Connect Pixel" + "Done" on the success screen. The user is mid-intake,
        // we don't want to yank them to the campaigns panel.
        <AdAccountSelectorModal
          integration={INTEGRATIONS.meta}
          adAccounts={adAccounts}
          onSelect={handleAccountSelectorClosed}
          onConnectPixel={handleAccountSelectorClosed}
          onClose={handleAccountSelectorClosed}
        />
      )}

      {showSetupModal && (
        <IntegrationSetupModal
          integration={INTEGRATIONS.meta}
          onClose={handleSetupClosed}
          onRefresh={handleSetupRefresh}
          syncing={false}
        />
      )}
    </div>
  );
}

function AccountSelectionPanel({ accountsCount, onOpen }) {
  return (
    <div className="rounded-md border border-slate/15 bg-slate/[0.02] p-3 space-y-2.5">
      <p className="text-[12px] text-ink/70 leading-snug">
        Meta is connected with {accountsCount} ad account{accountsCount === 1 ? "" : "s"}. Pick the one Blot should run campaigns on.
      </p>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex items-center px-3 py-1.5 rounded-md bg-plum text-white text-[12px] font-medium hover:bg-plum/90 transition-colors"
      >
        Choose ad account
      </button>
    </div>
  );
}

function SetupRequiredPanel({ onOpen }) {
  return (
    <div className="rounded-md border border-amber-200/60 bg-amber-50/50 p-3 space-y-2.5">
      <p className="text-[12px] text-ink/75 leading-snug">
        No ad account found on your Meta Business. Set one up in Events Manager, then come back.
      </p>
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex items-center text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
      >
        Walk me through it →
      </button>
    </div>
  );
}

function ConnectMetaPanel({ onConnect }) {
  return (
    <div className="px-1">
      <p className="text-[13px] text-ink font-medium">Connect Meta to pick a pixel</p>
      <p className="text-[12px] text-ink/60 mt-1">
        Connect from Settings — your pixel list will appear here automatically once you're done.
      </p>
      <button
        type="button"
        onClick={onConnect}
        className="mt-2.5 inline-flex items-center gap-1.5 text-[12px] text-plum/80 hover:text-plum transition-colors"
      >
        <LinkIcon className="w-3.5 h-3.5" />
        Connect Meta
      </button>
    </div>
  );
}

function NoPixelsPanel({ onRefresh, loading }) {
  return (
    <div className="rounded-md border border-amber-200/60 bg-amber-50/50 p-3 space-y-2">
      <p className="text-[12px] text-ink/75 leading-snug">
        Meta is connected, but no pixels were found on your ad account.
      </p>
      <div className="flex items-center gap-3">
        <a
          href="https://business.facebook.com/events_manager"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
        >
          Create a pixel →
        </a>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1 text-[12px] text-slate/60 hover:text-ink/70 transition-colors"
        >
          <ArrowPathIcon className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>
    </div>
  );
}

function PixelList({ pixels, selectedId, savedPixelId, onSelect, onRefresh, loading }) {
  return (
    <div className="space-y-0.5">
      {pixels.map((pixel) => (
        <PixelRow
          key={pixel.id}
          pixel={pixel}
          isSelected={pixel.id === selectedId}
          isSaved={pixel.id === savedPixelId}
          onSelect={() => onSelect(pixel.id)}
        />
      ))}
      <div className="pt-1">
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1 text-[11px] text-slate/50 hover:text-slate/70 transition-colors"
        >
          <ArrowPathIcon className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          Refresh pixels
        </button>
      </div>
    </div>
  );
}

// Status dot mapping — mirrors src/services/meta/pixel.js computePixelStatus:
//   active (fired recently)    → emerald
//   stale (fired days ago)     → amber
//   cold_start (never fired)   → slate
// The refresh-pixels endpoint attaches `status` per pixel; the previous
// implementation OR'd on `last_fired_time` which made every once-fired pixel
// read as "active" regardless of recency.
const PIXEL_STATUS_STYLE = {
  active:     { dot: "bg-emerald-500", label: "Active" },
  stale:      { dot: "bg-amber-400",   label: "Stale" },
  cold_start: { dot: "bg-slate/40",    label: "Cold start" },
};

function PixelRow({ pixel, isSelected, isSaved, onSelect }) {
  const statusStyle = PIXEL_STATUS_STYLE[pixel.status] || PIXEL_STATUS_STYLE.cold_start;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md text-left transition-colors ${
        isSelected ? "bg-coal/5" : "hover:bg-slate/5"
      }`}
    >
      <span
        className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors ${
          isSelected ? "border-ink" : "border-slate/30"
        }`}
      >
        {isSelected && <span className="w-2 h-2 rounded-full bg-coal" />}
      </span>
      <div className="flex-1 min-w-0">
        <span className="text-[13px] font-medium text-ink block truncate">{pixel.name}</span>
        <span className="text-[11px] text-ink/50">{pixel.id}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {isSaved && (
          <span className="inline-flex items-center gap-1 text-[11px] text-plum/75 font-medium">
            <CheckCircleIcon className="w-3 h-3" />
            Default
          </span>
        )}
        <span
          className={`w-1.5 h-1.5 rounded-full ${statusStyle.dot}`}
          title={statusStyle.label}
        />
      </div>
    </button>
  );
}
