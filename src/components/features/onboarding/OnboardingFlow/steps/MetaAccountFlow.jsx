"use client";

import { useState, useEffect } from "react";

export default function MetaAccountFlow({ metaInt, refetch, needsAccountSelection }) {
  const [adAccounts, setAdAccounts] = useState(null);
  const [selectError, setSelectError] = useState(null);

  useEffect(() => {
    if (needsAccountSelection && metaInt?.metadata?.ad_accounts?.length && !adAccounts) {
      setAdAccounts(metaInt.metadata.ad_accounts);
    }
  }, [needsAccountSelection, metaInt?.metadata?.ad_accounts]);

  const fetchAdAccounts = async () => {
    try {
      const res = await fetch("/api/integrations/meta/refresh-accounts", { method: "POST" });
      const data = await res.json();
      if (data.ad_accounts?.length) setAdAccounts(data.ad_accounts);
    } catch {
      setSelectError("Failed to load ad accounts");
    }
  };

  if (!adAccounts) {
    return (
      <div className="text-center">
        <button
          onClick={fetchAdAccounts}
          className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors"
        >
          Select Ad Account
        </button>
      </div>
    );
  }

  return <InlineAccountSelector accounts={adAccounts} error={selectError} refetch={refetch} />;
}

function InlineAccountSelector({ accounts, error, refetch }) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(error);

  const toggle = (id) => {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/integrations/meta/select-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adAccountIds: selectedIds }),
      });
      if (!res.ok) throw new Error("Failed to save selection");
      await refetch();
    } catch (err) {
      setSaveError(err.message);
    }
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
      {saveError && <p className="text-xs text-apricot mb-3">{saveError}</p>}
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
