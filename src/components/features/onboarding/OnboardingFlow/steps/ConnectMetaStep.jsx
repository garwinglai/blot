"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { INTEGRATIONS } from "@/data/integrations";
import { useIntegrations } from "@/hooks";
import PixelStatusBadge from "@/components/features/settings/IntegrationsSection/PixelStatusBadge";
import InlinePixelSelector from "./InlinePixelSelector";
import useOnboardingOAuth from "../useOnboardingOAuth";


export default function ConnectMetaStep({ onConnect, onSkip, onContinue, onBack }) {
  const { connecting, lastResult, error: oauthError, startOAuth } = useOnboardingOAuth();
  const { integrations, refetch } = useIntegrations();
  const [adAccounts, setAdAccounts] = useState(null);
  const [pixelsToSelect, setPixelsToSelect] = useState(null);
  const [selectError, setSelectError] = useState(null);
  const [refreshingPixels, setRefreshingPixels] = useState(false);

  const metaInt = integrations?.find((i) => i.platform === "meta");
  const needsAccountSelection = metaInt?.metadata?.needs_account_selection;
  const isConnected = metaInt && !metaInt.metadata?.setup_required;

  // After OAuth, check if we need account selection
  useEffect(() => {
    if (lastResult?.integration === "meta" && lastResult?.status === "select_account") {
      fetchAdAccounts();
    }
  }, [lastResult]);

  // Populate accounts from integration metadata (avoids extra API call).
  // Fresh OAuth callback stores them as `all_available_accounts` (matches the
  // legacy select-accounts key). Older rows used `ad_accounts`. Read either.
  useEffect(() => {
    const md = metaInt?.metadata;
    const list = md?.ad_accounts?.length ? md.ad_accounts : md?.all_available_accounts;
    if (needsAccountSelection && list?.length && !adAccounts) {
      setAdAccounts(list);
    }
  }, [needsAccountSelection, metaInt?.metadata?.ad_accounts, metaInt?.metadata?.all_available_accounts]);

  // Track whether OAuth completed in this session (prevents auto-advance on back-nav)
  const didOAuthThisSession = useRef(false);
  useEffect(() => {
    if (lastResult?.integration === "meta" && lastResult?.success) {
      didOAuthThisSession.current = true;
    }
  }, [lastResult]);

  // After account connected, always fetch and show pixel selector
  useEffect(() => {
    if (!didOAuthThisSession.current || !isConnected || !metaInt?.ad_account_id) return;
    if (pixelsToSelect !== null) return; // Already showing pixel step
    fetchPixels();
  }, [isConnected, metaInt?.ad_account_id]);

  const fetchPixels = async () => {
    try {
      const res = await fetch("/api/integrations/meta/refresh-pixels", { method: "POST" });
      const data = await res.json();
      setPixelsToSelect(data.pixels?.length ? data.pixels : []);
    } catch {
      setPixelsToSelect([]);
    }
  };

  // Re-pull after the user assigns a pixel to the ad account in Events Manager.
  const refreshPixels = async () => {
    setRefreshingPixels(true);
    await fetchPixels();
    setRefreshingPixels(false);
  };

  const fetchAdAccounts = async () => {
    try {
      const res = await fetch("/api/integrations/meta/refresh-accounts", { method: "POST" });
      const data = await res.json();
      if (data.ad_accounts?.length) {
        setAdAccounts(data.ad_accounts);
      }
    } catch {
      setSelectError("Failed to load ad accounts");
    }
  };

  const busy = !!connecting || (!!adAccounts && !isConnected) || !!pixelsToSelect;

  return (
    <div>
      <div className="text-center">
      <Image
        src={INTEGRATIONS.meta.logo}
        alt="Meta"
        width={48}
        height={48}
        className="mx-auto mb-4 opacity-60"
      />
      <h1 className="text-2xl font-semibold text-ink mb-2">Connect Meta Ads</h1>
      <p className="text-slate text-sm mb-8">
        Link your ad account so Blot can analyze and optimize your campaigns.
      </p>

      {pixelsToSelect ? (
        <InlinePixelSelector
          pixels={pixelsToSelect}
          adAccountName={metaInt?.metadata?.ad_account_name}
          onRefresh={refreshPixels}
          refreshing={refreshingPixels}
          onSelect={async () => {
            await refetch();
            setPixelsToSelect(null);
            onConnect(metaInt.ad_account_id, metaInt?.metadata?.pixel_status);
          }}
          onSkip={() => {
            setPixelsToSelect(null);
            onConnect(metaInt.ad_account_id, null);
          }}
        />
      ) : isConnected && metaInt?.ad_account_id ? (
        <ConnectedState
          accountName={metaInt.metadata?.ad_account_name || metaInt.ad_account_id}
          pixelName={metaInt.metadata?.pixel_name}
          pixelStatus={metaInt.metadata?.pixel_status}
          onContinue={onContinue}
          onChangeAccount={() => startOAuth(INTEGRATIONS.meta)}
          onChangePixel={fetchPixels}
        />
      ) : adAccounts ? (
        <InlineAccountSelector
          accounts={adAccounts}
          error={selectError}
          onSelect={async (ids) => {
            try {
              const res = await fetch("/api/integrations/meta/select-accounts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ adAccountIds: ids }),
              });
              if (!res.ok) throw new Error("Failed to save selection");
              await refetch();
            } catch (err) {
              setSelectError(err.message);
            }
          }}
        />
      ) : (
        <ConnectActions
          connecting={connecting}
          oauthError={oauthError}
          needsAccountSelection={needsAccountSelection}
          onStartOAuth={() => startOAuth(INTEGRATIONS.meta)}
          onFetchAccounts={fetchAdAccounts}
          onSkip={onSkip}
          metaInt={metaInt}
        />
      )}
      </div>
    </div>
  );
}

function ConnectedState({ accountName, pixelName, pixelStatus, onContinue, onChangeAccount, onChangePixel }) {
  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate/15 divide-y divide-slate/10 text-left">
        <ConnectedRow
          label="Ad Account"
          value={accountName}
          onAction={onChangeAccount}
          actionLabel="Change"
        />
        <ConnectedRow
          label="Pixel"
          value={pixelName || "Not connected"}
          badge={pixelStatus && <PixelStatusBadge status={pixelStatus} />}
          onAction={onChangePixel}
          actionLabel={pixelName ? "Change" : "Connect"}
          muted={!pixelName}
        />
      </div>
      <button
        onClick={onContinue}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors"
      >
        Continue
      </button>
    </div>
  );
}

function ConnectedRow({ label, value, badge, onAction, actionLabel, muted }) {
  return (
    <div className="flex items-center justify-between px-4 py-3">
      <div className="min-w-0 flex-1">
        <span className="text-xs text-slate block mb-0.5">{label}</span>
        <div className="flex items-center gap-2">
          <p className={`text-sm font-medium truncate ${muted ? "text-slate" : "text-ink"}`}>{value}</p>
          {badge}
        </div>
      </div>
      <button onClick={onAction} className="text-xs text-plum hover:underline shrink-0 ml-3">
        {actionLabel}
      </button>
    </div>
  );
}

function ConnectActions({ connecting, oauthError, needsAccountSelection, onStartOAuth, onFetchAccounts, onSkip, metaInt }) {
  return (
    <div className="space-y-3">
      {needsAccountSelection ? (
        <button
          onClick={onFetchAccounts}
          className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors"
        >
          Select Ad Account
        </button>
      ) : (
        <button
          onClick={onStartOAuth}
          disabled={!!connecting}
          className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
        >
          {connecting && (
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          )}
          {connecting ? "Connecting..." : "Connect Meta Ads"}
        </button>
      )}
      {connecting && (
        <p className="text-xs text-slate">Complete the login in the popup window</p>
      )}
      {oauthError && <p className="text-xs text-apricot">{oauthError}</p>}
      {metaInt?.metadata?.pixel_status && (
        <div className="flex justify-center">
          <PixelStatusBadge status={metaInt.metadata.pixel_status} />
        </div>
      )}
      <button
        onClick={onSkip}
        disabled={!!connecting}
        className="w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
      >
        Skip for now
      </button>
    </div>
  );
}

function InlineAccountSelector({ accounts, error, onSelect }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [saving, setSaving] = useState(false);

  const toggle = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSave = async () => {
    setSaving(true);
    await onSelect(selectedIds);
    setSaving(false);
  };

  return (
    <div className="text-left">
      <h2 className="text-sm font-medium text-ink mb-3">Select your ad account</h2>
      <div className={`space-y-2 mb-4 overflow-y-auto ${accounts.length > 3 ? 'max-h-44' : ''}`}>
        {accounts.map((account) => {
          const isDisabled = account.status === 2;
          const isSelected = selectedIds.includes(account.id);
          return (
            <button
              key={account.id}
              onClick={() => !isDisabled && toggle(account.id)}
              disabled={isDisabled}
              className={`w-full flex items-center gap-3 p-3 rounded-lg border-2 transition-all text-left ${
                isSelected
                  ? "border-plum bg-plum/5"
                  : isDisabled
                    ? "border-slate/10 bg-slate/5 opacity-50 cursor-not-allowed"
                    : "border-slate/20 hover:border-slate/40"
              }`}
            >
              <div className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 ${
                isSelected ? "bg-plum border-plum" : "border-slate/40 bg-white"
              }`}>
                {isSelected && (
                  <svg className="w-2.5 h-2.5 text-white" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-medium text-ink truncate block">{account.name}</span>
                <span className="text-xs text-slate">{account.id} · {account.currency}</span>
              </div>
            </button>
          );
        })}
      </div>
      {error && <p className="text-xs text-apricot mb-3">{error}</p>}
      <button
        onClick={handleSave}
        disabled={selectedIds.length === 0 || saving}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {saving ? "Saving..." : `Connect ${selectedIds.length || ""} Account${selectedIds.length !== 1 ? "s" : ""}`}
      </button>
    </div>
  );
}

