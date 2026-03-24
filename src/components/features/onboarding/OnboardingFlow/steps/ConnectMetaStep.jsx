"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { INTEGRATIONS } from "@/data/integrations";
import { useIntegrations } from "@/hooks";
import PixelStatusBadge from "@/components/features/settings/IntegrationsSection/PixelStatusBadge";
import useOnboardingOAuth from "../useOnboardingOAuth";

export default function ConnectMetaStep({ onConnect, onSkip, onBack, brandImport }) {
  const { connecting, lastResult, error: oauthError, startOAuth } = useOnboardingOAuth();
  const { integrations, refetch } = useIntegrations();
  const [adAccounts, setAdAccounts] = useState(null);
  const [selectError, setSelectError] = useState(null);

  const metaInt = integrations?.find((i) => i.platform === "meta");
  const needsAccountSelection = metaInt?.metadata?.needs_account_selection;
  const isConnected = metaInt && !metaInt.metadata?.setup_required;

  // After OAuth, check if we need account selection
  useEffect(() => {
    if (lastResult?.integration === "meta" && lastResult?.status === "select_account") {
      fetchAdAccounts();
    }
  }, [lastResult]);

  // Populate accounts from integration metadata (avoids extra API call)
  useEffect(() => {
    if (needsAccountSelection && metaInt?.metadata?.ad_accounts?.length && !adAccounts) {
      setAdAccounts(metaInt.metadata.ad_accounts);
    }
  }, [needsAccountSelection, metaInt?.metadata?.ad_accounts]);

  // Track whether OAuth completed in this session (prevents auto-advance on back-nav)
  const didOAuthThisSession = useRef(false);
  useEffect(() => {
    if (lastResult?.integration === "meta" && lastResult?.success) {
      didOAuthThisSession.current = true;
    }
  }, [lastResult]);

  // Auto-advance only after fresh OAuth, not on mount with existing connection
  useEffect(() => {
    if (didOAuthThisSession.current && isConnected && metaInt?.ad_account_id) {
      const pixelStatus = metaInt?.metadata?.pixel_status || null;
      onConnect(metaInt.ad_account_id, pixelStatus);
    }
  }, [isConnected, metaInt?.ad_account_id]);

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

  return (
    <div>
      <button
        onClick={onBack}
        className="mb-4 text-sm text-slate/60 hover:text-slate transition-colors"
      >
        &larr; Back
      </button>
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

      {brandImport && brandImport.status !== "idle" && (
        <ImportStatusBanner status={brandImport.status} />
      )}
      {adAccounts ? (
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
        className="w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors"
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
      <div className="space-y-2 mb-4 max-h-60 overflow-y-auto">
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

function ImportStatusBanner({ status }) {
  if (status === "importing") {
    return (
      <div className="flex items-center gap-2 text-sm text-slate mb-6 justify-center">
        <div className="w-3.5 h-3.5 border-2 border-plum border-t-transparent rounded-full animate-spin shrink-0" />
        <span>Your brand is being analyzed in the background...</span>
      </div>
    );
  }
  if (status === "done") {
    return (
      <div className="flex items-center gap-2 text-sm text-emerald-600 mb-6 justify-center">
        <svg className="w-3.5 h-3.5 shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
        </svg>
        <span>Brand analysis complete</span>
      </div>
    );
  }
  if (status === "error") {
    return (
      <div className="flex items-center gap-2 text-sm text-apricot mb-6 justify-center">
        <span>Brand analysis hit an issue — we'll retry on the next step</span>
      </div>
    );
  }
  return null;
}
