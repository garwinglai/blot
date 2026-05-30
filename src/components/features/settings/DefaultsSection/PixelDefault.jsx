"use client";

import { useState, useCallback, useEffect } from "react";
import {
  ExclamationTriangleIcon,
  ArrowPathIcon,
  LinkIcon,
  ArrowTopRightOnSquareIcon,
} from "@heroicons/react/24/outline";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";
import { useMetaPixels } from "@/hooks/integrations/useMetaPixels";
import { useCampaignDefaults } from "@/hooks/settings";
import AdAccountSelectorModal from "@/components/features/settings/IntegrationsSection/AdAccountSelectorModal";
import IntegrationSetupModal from "@/components/features/settings/IntegrationsSection/IntegrationSetupModal";
import { INTEGRATIONS } from "@/data/integrations";

/**
 * Settings → Defaults → Pixel.
 *
 * Pick the default Meta pixel for new campaigns. Writes the choice to two
 * places so the strategist can skip the pixel intake card:
 *   - user_integrations.metadata.pixel_id ("the user's preferred pixel")
 *   - business_profiles.campaign_defaults.pixel ("skip the question")
 *
 * UX mirrors AdRegion / Audience defaults: radio row per pixel, click to
 * select + expand the details, Save / Clear at the bottom right.
 */
export default function PixelDefault({ onSwitchTab }) {
  const { integrations, refetch } = useIntegrations();
  const { pixel: defaultPixel, setSection } = useCampaignDefaults();
  const [error, setError] = useState(null);
  const [showAccountSelector, setShowAccountSelector] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);

  const metaIntegration = integrations?.find((i) => i.platform === "meta" && i.is_active);
  const metaMetadata = metaIntegration?.metadata || {};
  const adAccounts = metaMetadata.ad_accounts || metaMetadata.all_available_accounts || [];
  const needsAccountSelection = !!metaMetadata.needs_account_selection && adAccounts.length > 0;
  const setupRequired = !!metaMetadata.setup_required && !metaIntegration?.ad_account_id && adAccounts.length === 0;
  const hasAdAccount = !!metaIntegration?.ad_account_id && !needsAccountSelection && !setupRequired;
  const preferredPixelId = hasAdAccount ? metaMetadata.pixel_id || null : null;

  const { pixels, loading, error: pixelsError, refresh } = useMetaPixels(hasAdAccount);

  // Default-selection state — same JSONB the intake "Save as default" path
  // writes ({ id, name, behavior: "use_default" }). `mode` is the candidate
  // the user is composing; `savedId` is the committed value. They diverge
  // while picking and snap back together on Save / Clear.
  const savedId = defaultPixel?.id || null;
  const hasDefault = !!savedId;
  const [mode, setMode] = useState(savedId);
  const [savingDefault, setSavingDefault] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Re-sync local `mode` when the saved default changes from outside this
  // panel (e.g. an intake submit also writes here, or another tab clears it).
  useEffect(() => {
    setMode(savedId);
    setJustSaved(false);
  }, [savedId]);

  const handleSaveDefault = useCallback(async () => {
    if (!mode) return;
    const picked = pixels.find((p) => p.id === mode);
    if (!picked) return;
    setSavingDefault(true);
    setError(null);
    setJustSaved(false);
    try {
      // Mirror to user_integrations.metadata.pixel_id (the per-account
      // "preferred pixel") so the strategist's pixel intake pre-selects this
      // pixel even before checking campaign_defaults. No-op if unchanged.
      if (picked.id !== preferredPixelId) {
        const res = await fetch("/api/integrations/meta/select-pixel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pixelId: picked.id }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Couldn't save pixel");
        }
        await refetch();
      }
      await setSection("pixel", { id: picked.id, name: picked.name, behavior: "use_default" });
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
      setJustSaved(true);
    } catch (err) {
      setError(err.message || "Couldn't save default");
    } finally {
      setSavingDefault(false);
    }
  }, [mode, pixels, preferredPixelId, refetch, setSection]);

  // Clears campaign_defaults.pixel only — keeps the preferred-pixel pointer
  // so future flows still pre-select but ask for confirmation. Matches the
  // prior contract documented at the top of the file.
  const handleClearDefault = useCallback(async () => {
    setSavingDefault(true);
    setError(null);
    setJustSaved(false);
    try {
      await setSection("pixel", null);
      setMode(null);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("strategist:context-changed"));
      }
    } catch (err) {
      setError(err.message || "Couldn't clear default");
    } finally {
      setSavingDefault(false);
    }
  }, [setSection]);

  return (
    <div>
      <Header />

      {!metaIntegration ? (
        <ConnectMeta onConnect={() => onSwitchTab?.("integrations")} />
      ) : needsAccountSelection ? (
        <AccountSelectionBanner count={adAccounts.length} onOpen={() => setShowAccountSelector(true)} />
      ) : setupRequired ? (
        <SetupBanner onOpen={() => setShowSetupModal(true)} />
      ) : loading && pixels.length === 0 ? (
        <p className="text-[12px] text-slate/60 py-3">Loading pixels…</p>
      ) : pixels.length === 0 ? (
        <NoPixels onRefresh={refresh} loading={loading} />
      ) : (
        <PixelList
          pixels={pixels}
          mode={mode}
          onSelectMode={setMode}
          preferredPixelId={preferredPixelId}
          onRefresh={refresh}
          loading={loading}
          savingDefault={savingDefault}
        />
      )}

      {(error || pixelsError) && (
        <div className="mt-3 flex items-start gap-2 px-3 py-2.5 rounded-md border border-red-200/60 bg-red-50/50">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error || pixelsError}</p>
        </div>
      )}

      {hasAdAccount && pixels.length > 0 && (
        <div className="mt-5 flex items-center justify-end gap-2">
          {hasDefault && (
            <button
              type="button"
              onClick={handleClearDefault}
              disabled={savingDefault}
              className="px-3 py-1.5 text-[13px] text-ink/65 hover:text-ink transition-colors disabled:cursor-not-allowed"
            >
              Clear default
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveDefault}
            disabled={!mode || savingDefault || mode === savedId}
            className="px-3 py-1.5 rounded-md bg-coal text-white text-[13px] font-medium hover:bg-coal/90 transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          >
            {savingDefault ? "Saving…" : justSaved && mode === savedId ? "Saved" : "Save as default"}
          </button>
        </div>
      )}

      {showAccountSelector && (
        <AdAccountSelectorModal
          integration={INTEGRATIONS.meta}
          adAccounts={adAccounts}
          onSelect={async () => { setShowAccountSelector(false); await refetch(undefined, { revalidate: true }); }}
          onConnectPixel={async () => { setShowAccountSelector(false); await refetch(undefined, { revalidate: true }); }}
          onClose={async () => { setShowAccountSelector(false); await refetch(undefined, { revalidate: true }); }}
        />
      )}
      {showSetupModal && (
        <IntegrationSetupModal
          integration={INTEGRATIONS.meta}
          onClose={() => setShowSetupModal(false)}
          onRefresh={async () => { await refetch(undefined, { revalidate: true }); }}
          syncing={false}
        />
      )}
    </div>
  );
}

function Header() {
  return (
    <div className="mb-5">
      <h2 className="text-lg font-medium text-ink">Default pixel</h2>
      <p className="text-sm text-slate mt-1">
        The pixel Blot uses for new Sales campaigns. Pick one and save it as default.
      </p>
    </div>
  );
}

function ConnectMeta({ onConnect }) {
  return (
    <div className="rounded-lg border border-slate/15 bg-paper p-4">
      <p className="text-[13px] text-ink font-medium">Connect Meta to pick a pixel</p>
      <p className="text-[12px] text-ink/60 mt-1 leading-snug">
        Your pixel list will appear here once Meta is connected.
      </p>
      <button
        type="button"
        onClick={onConnect}
        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-coal text-white text-[12px] font-medium hover:bg-coal/90 transition-colors"
      >
        <LinkIcon className="w-3.5 h-3.5" />
        Connect Meta
      </button>
    </div>
  );
}

function AccountSelectionBanner({ count, onOpen }) {
  return (
    <div className="rounded-md border border-slate/15 bg-slate/[0.02] p-3 space-y-2.5">
      <p className="text-[12px] text-ink/70 leading-snug">
        Meta is connected with {count} ad account{count === 1 ? "" : "s"}. Pick the one Blot should run campaigns on.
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

function SetupBanner({ onOpen }) {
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

function NoPixels({ onRefresh, loading }) {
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

const PIXEL_STATUS_STYLE = {
  active:     { dot: "bg-emerald-500", label: "Active" },
  stale:      { dot: "bg-amber-400",   label: "Stale" },
  cold_start: { dot: "bg-slate/40",    label: "No events yet" },
};

function PixelList({ pixels, mode, onSelectMode, preferredPixelId, onRefresh, loading, savingDefault }) {
  return (
    <div>
      <div className="space-y-0.5">
        {pixels.map((p) => (
          <PixelRow
            key={p.id}
            pixel={p}
            selected={mode === p.id}
            onSelect={() => onSelectMode(p.id)}
            isPreferred={p.id === preferredPixelId}
            disabled={savingDefault}
          />
        ))}
      </div>
      <div className="pt-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading || savingDefault}
          className="inline-flex items-center gap-1 text-[11px] text-slate/50 hover:text-slate/70 transition-colors"
        >
          <ArrowPathIcon className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          Refresh pixels
        </button>
      </div>
    </div>
  );
}

function PixelRow({ pixel, selected, onSelect, isPreferred, disabled }) {
  const status = PIXEL_STATUS_STYLE[pixel.status] || PIXEL_STATUS_STYLE.cold_start;
  const lastFired = formatLastFired(pixel.last_fired_time);
  const eventsManagerUrl = `https://business.facebook.com/events_manager2/list/pixel/${pixel.id}/overview`;

  return (
    <div>
      <button
        type="button"
        onClick={onSelect}
        disabled={disabled}
        className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-md text-left transition-colors
          ${selected ? "bg-coal/5" : "hover:bg-slate/5"}
          ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
      >
        <span
          className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors
            ${selected ? "border-ink" : "border-slate/30"}`}
        >
          {selected && <span className="w-2 h-2 rounded-full bg-coal" />}
        </span>
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dot}`} title={status.label} />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium text-ink truncate">{pixel.name}</p>
          <p className="text-[11px] text-ink/55 mt-0.5 truncate">
            {status.label}{lastFired ? ` · ${lastFired}` : ""}
          </p>
        </div>
        {isPreferred && !selected && (
          <span className="text-[10px] text-slate/55 shrink-0">Preferred</span>
        )}
      </button>

      {/* Expand on selection — pixel ID + Events Manager deep-link. Mirrors
          the AdRegion / Audience pattern: select reveals the data. */}
      {selected && (
        <div className="pl-7 pr-2 pb-3 pt-2 space-y-3">
          <div className="space-y-1">
            <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50">Pixel ID</p>
            <p className="text-[12px] font-mono text-ink/70 break-all">{pixel.id}</p>
          </div>
          <div className="flex items-center gap-4 text-[12px]">
            <a
              href={eventsManagerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-ink/60 hover:text-ink transition-colors"
            >
              <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
              View in Events Manager
            </a>
          </div>
        </div>
      )}
    </div>
  );
}

function formatLastFired(iso) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return null;
  const ms = Date.now() - then;
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return "fired just now";
  if (minutes < 60) return `fired ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `fired ${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `fired ${days}d ago`;
  if (days < 30) return `fired ${Math.floor(days / 7)}w ago`;
  return `fired ${Math.floor(days / 30)}mo ago`;
}
