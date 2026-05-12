"use client";

import { useState, useCallback } from "react";
import { ExclamationTriangleIcon, CheckCircleIcon, ArrowPathIcon, LinkIcon } from "@heroicons/react/24/outline";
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
 * Clicking the currently-default row clears the default (keeps the preferred
 * pixel pointer; future flows still pre-select but ask).
 */
export default function PixelDefault({ onSwitchTab }) {
  const { integrations, refetch } = useIntegrations();
  const { pixel: defaultPixel, setSection } = useCampaignDefaults();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [showAccountSelector, setShowAccountSelector] = useState(false);
  const [showSetupModal, setShowSetupModal] = useState(false);

  const metaIntegration = integrations?.find((i) => i.platform === "meta" && i.is_active);
  const metaMetadata = metaIntegration?.metadata || {};
  const adAccounts = metaMetadata.ad_accounts || metaMetadata.all_available_accounts || [];
  const needsAccountSelection = !!metaMetadata.needs_account_selection && adAccounts.length > 0;
  const setupRequired = !!metaMetadata.setup_required && !metaIntegration?.ad_account_id && adAccounts.length === 0;
  const hasAdAccount = !!metaIntegration?.ad_account_id && !needsAccountSelection && !setupRequired;
  const savedPixelId = hasAdAccount ? metaMetadata.pixel_id || null : null;
  const defaultPixelId = defaultPixel?.id || null;

  const { pixels, loading, error: pixelsError, refresh } = useMetaPixels(hasAdAccount);

  const setAsDefault = useCallback(async (pixelId, pixelName) => {
    setSaving(true);
    setError(null);
    try {
      if (pixelId !== savedPixelId) {
        const res = await fetch("/api/integrations/meta/select-pixel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pixelId }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || "Couldn't save pixel");
        }
        await refetch();
      }
      await setSection("pixel", { id: pixelId, name: pixelName, behavior: "use_default" });
    } catch (err) {
      setError(err.message || "Couldn't save default");
    } finally {
      setSaving(false);
    }
  }, [savedPixelId, refetch, setSection]);

  const clearDefault = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      await setSection("pixel", null);
    } catch (err) {
      setError(err.message || "Couldn't clear default");
    } finally {
      setSaving(false);
    }
  }, [setSection]);

  const handleRowClick = (pixel) => {
    if (saving) return;
    if (pixel.id === defaultPixelId) clearDefault();
    else setAsDefault(pixel.id, pixel.name);
  };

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
          defaultPixelId={defaultPixelId}
          savedPixelId={savedPixelId}
          onSelect={handleRowClick}
          onRefresh={refresh}
          loading={loading}
          saving={saving}
        />
      )}

      {(error || pixelsError) && (
        <div className="mt-3 flex items-start gap-2 px-3 py-2.5 rounded-md border border-red-200/60 bg-red-50/50">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <p className="text-[12px] text-ink/75 leading-snug">{error || pixelsError}</p>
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
        Pick the pixel Blot uses for new Sales campaigns. Click your default again to clear it.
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
        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-ink text-white text-[12px] font-medium hover:bg-ink/90 transition-colors"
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
  cold_start: { dot: "bg-slate/40",    label: "Cold start" },
};

function PixelList({ pixels, defaultPixelId, savedPixelId, onSelect, onRefresh, loading, saving }) {
  return (
    <div>
      <div className="space-y-0.5">
        {pixels.map((p) => {
          const isDefault = p.id === defaultPixelId;
          const isPreferred = !isDefault && p.id === savedPixelId;
          const status = PIXEL_STATUS_STYLE[p.status] || PIXEL_STATUS_STYLE.cold_start;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p)}
              disabled={saving}
              className={`w-full flex items-center gap-3 px-2.5 py-2.5 rounded-md text-left transition-colors disabled:cursor-not-allowed
                ${isDefault ? "bg-ink/5" : "hover:bg-slate/5"}`}
            >
              <span
                className={`w-4 h-4 rounded-full border shrink-0 flex items-center justify-center transition-colors
                  ${isDefault ? "border-ink" : "border-slate/30"}`}
              >
                {isDefault && <span className="w-2 h-2 rounded-full bg-ink" />}
              </span>
              <div className="flex-1 min-w-0">
                <span className="text-[13px] font-medium text-ink block truncate">{p.name}</span>
                <span className="text-[11px] text-ink/50">{p.id}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {isDefault && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-plum/75 font-medium">
                    <CheckCircleIcon className="w-3 h-3" />
                    Default
                  </span>
                )}
                {isPreferred && (
                  <span className="text-[11px] text-slate/60">Preferred</span>
                )}
                <span
                  className={`w-1.5 h-1.5 rounded-full ${status.dot}`}
                  title={status.label}
                />
              </div>
            </button>
          );
        })}
      </div>
      <div className="pt-2">
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading || saving}
          className="inline-flex items-center gap-1 text-[11px] text-slate/50 hover:text-slate/70 transition-colors"
        >
          <ArrowPathIcon className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          Refresh pixels
        </button>
      </div>
    </div>
  );
}
