"use client";

import { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";

const ACCOUNT_STATUS = {
  1: { label: "Active", color: "text-emerald-600" },
  2: { label: "Disabled", color: "text-red-500" },
  3: { label: "Unsettled", color: "text-amber-500" },
  7: { label: "Pending Review", color: "text-slate" },
  100: { label: "Pending Closure", color: "text-slate" },
  101: { label: "Closed", color: "text-slate" },
  201: { label: "Any Closed", color: "text-slate" },
  202: { label: "Any Active", color: "text-emerald-600" },
};

export default function AdAccountSelectorModal({
  integration,
  adAccounts,
  onSelect,
  onConnectPixel,
  onGoToCampaigns,
  onClose,
}) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  if (!integration || !adAccounts?.length) return null;

  const toggleAccount = (accountId) => {
    setSelectedIds((prev) =>
      prev.includes(accountId)
        ? prev.filter((id) => id !== accountId)
        : [...prev, accountId]
    );
  };

  const selectAll = () => {
    const selectableIds = adAccounts
      .filter((a) => a.status !== 2)
      .map((a) => a.id);
    setSelectedIds(selectableIds);
  };

  const deselectAll = () => {
    setSelectedIds([]);
  };

  const handleSave = async () => {
    if (selectedIds.length === 0) return;

    setSaving(true);
    setError(null);

    try {
      const res = await fetch("/api/integrations/meta/select-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ adAccountIds: selectedIds }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to save selection");
        return;
      }

      setSaved(true);
    } catch (err) {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const selectableCount = adAccounts.filter((a) => a.status !== 2).length;
  const allSelected = selectedIds.length === selectableCount;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div
        className="absolute inset-0 bg-ink/50 backdrop-blur-sm"
        onClick={onClose}
      />

      <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 p-6 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">
              Select Ad Accounts
            </h2>
            <p className="text-sm text-slate mt-1">
              Choose which Meta ad accounts to connect with Blot
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate hover:text-ink transition-colors"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {saved ? (
          <div className="space-y-3">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 flex items-center gap-2">
              <svg className="w-4 h-4 shrink-0 text-emerald-500" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
              <span className="text-sm text-emerald-700">Ad account connected</span>
            </div>
            <p className="text-sm text-slate">Connect your Meta Pixel to optimize ads for conversions instead of just clicks.</p>
            <button
              onClick={() => { onSelect?.(); onConnectPixel?.(); }}
              className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium transition-colors"
            >
              Connect Pixel
            </button>
            <button
              onClick={() => onGoToCampaigns?.()}
              className="w-full px-4 py-2 text-sm text-plum hover:text-plum/80 font-medium transition-colors"
            >
              Go to Campaigns
            </button>
            <button
              onClick={() => onSelect?.()}
              className="w-full text-center text-sm text-slate hover:text-ink transition-colors"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Select All / Deselect All */}
            <div className="flex items-center justify-between mb-3">
              <span className="text-sm text-slate">
                {selectedIds.length} of {selectableCount} selected
              </span>
              <button
                onClick={allSelected ? deselectAll : selectAll}
                className="text-sm text-plum hover:underline"
              >
                {allSelected ? "Deselect all" : "Select all"}
              </button>
            </div>

            {/* Account List */}
            <div className="space-y-2 mb-6">
              {adAccounts.map((account) => {
                const status = ACCOUNT_STATUS[account.status] || {
                  label: "Unknown",
                  color: "text-slate",
                };
                const isSelected = selectedIds.includes(account.id);
                const isDisabled = account.status === 2; // Disabled accounts

                return (
                  <button
                    key={account.id}
                    onClick={() => !isDisabled && toggleAccount(account.id)}
                    disabled={isDisabled}
                    className={`w-full flex items-center gap-3 p-4 rounded-lg border-2 transition-all text-left ${
                      isSelected
                        ? "border-plum bg-plum/5"
                        : isDisabled
                          ? "border-slate/10 bg-slate/5 opacity-50 cursor-not-allowed"
                          : "border-slate/20 hover:border-slate/40"
                    }`}
                  >
                    {/* Checkbox */}
                    <div
                      className={`w-5 h-5 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? "bg-plum border-plum"
                          : "border-slate/40 bg-white"
                      }`}
                    >
                      {isSelected && <CheckIcon className="w-3 h-3 text-white" />}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink truncate">
                          {account.name}
                        </span>
                        <span className={`text-xs ${status.color}`}>
                          {status.label}
                        </span>
                      </div>
                      <div className="text-xs text-slate mt-0.5">
                        {account.id} · {account.currency}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Error */}
            {error && (
              <div className="mb-4 px-4 py-3 rounded-md text-sm bg-red-50 text-red-600 border border-red-200">
                {error}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleSave}
                disabled={selectedIds.length === 0 || saving}
                className="flex-1 px-4 py-2 bg-plum text-white rounded-lg hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {saving
                  ? "Saving..."
                  : `Connect ${selectedIds.length} Account${selectedIds.length !== 1 ? "s" : ""}`}
              </button>
              <button
                onClick={onClose}
                className="px-4 py-2 text-slate hover:text-ink transition-colors"
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
