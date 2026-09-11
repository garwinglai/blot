"use client";

import { useState, useEffect } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { ModalPortal } from "@/components/ui";
import { useMetaModalHold } from "@/components/features/tutorial/useMetaModalHold";

const ACCOUNT_STATUS = {
  1: { label: "Active", color: "text-sage-deep" },
  2: { label: "Disabled", color: "text-apricot-deep" },
  3: { label: "Unsettled", color: "text-amber-deep" },
  7: { label: "Pending Review", color: "text-slate" },
  100: { label: "Pending Closure", color: "text-slate" },
  101: { label: "Closed", color: "text-slate" },
  201: { label: "Any Closed", color: "text-slate" },
  202: { label: "Any Active", color: "text-sage-deep" },
};

export default function AdAccountSelectorModal({
  integration,
  adAccounts,
  onSelect,
  onConnectPixel,
  onClose,
}) {
  const [selectedIds, setSelectedIds] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  /**
   * ⚠️ THE FIRST OF THREE DIALOGS, AND THE HOLD HAS TO START HERE. Picking an
   * account is what makes `metaConnected` true, so the walkthrough would start
   * speaking the moment this one is answered and carry on behind the pixel dialog
   * that follows it. Holding from here covers the whole chain. See useMetaModalHold.
   */
  useMetaModalHold(Boolean(integration && adAccounts?.length));

  // Reset internal state whenever the modal re-opens. The parent keeps this
  // component mounted (guarded via `if (!integration) return null`), so stale
  // state would leak across disconnect/reconnect cycles without this.
  useEffect(() => {
    if (integration) {
      setSelectedIds([]);
      setSaving(false);
      setError(null);
    }
  }, [integration]);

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

      // Ad account is now saved — close this modal and hand off directly to
      // the pixel selector. No interstitial success screen: the user already
      // knows they picked an account by being here, and the next decision is
      // about pixels, not a summary of the previous step.
      onSelect?.();
      onConnectPixel?.();
    } catch (err) {
      setError("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const selectableCount = adAccounts.filter((a) => a.status !== 2).length;
  const allSelected = selectedIds.length === selectableCount;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center">
      <div
        className="absolute inset-0 bg-coal/50 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Frame: column layout with pinned header + actions, scrollable list.
          max-h-[85vh] leaves breathing room on shorter viewports. */}
      <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 flex flex-col max-h-[85vh]">
        <div className="p-6 pb-0">
        {/* Header */}
        <div className="flex items-start justify-between mb-5">
          <div className="space-y-1">
            <h2 className="text-[15px] font-medium text-ink">Select ad accounts</h2>
            <p className="text-[13px] text-slate leading-snug">Pick one or more accounts for Blot to run campaigns on.</p>
          </div>
          <button
            onClick={onClose}
            className="p-1 -mr-1 -mt-1 text-slate hover:text-ink transition-colors shrink-0"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        </div>

        {/* The picker is the only view now. On successful save, handleSave
            closes this modal and opens PixelSelectorModal directly. */}
        <>
            <div className="px-6">
            {/* Selection toolbar — quiet, right-aligned, low contrast */}
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] text-slate">
                {selectedIds.length > 0 ? `${selectedIds.length} selected` : " "}
              </span>
              <button
                onClick={allSelected ? deselectAll : selectAll}
                className="text-[11px] text-slate hover:text-ink transition-colors"
              >
                {allSelected ? "Deselect all" : "Select all"}
              </button>
            </div>
            </div>

            {/* Scrollable account list — only this panel scrolls; header and
                actions stay pinned. min-h-0 lets flex + overflow cooperate. */}
            <div className="px-6 flex-1 overflow-y-auto min-h-0">
            <div className="space-y-0.5 -mx-1">
              {adAccounts.map((account) => {
                const status = ACCOUNT_STATUS[account.status] || { label: "Unknown", color: "text-slate" };
                const isSelected = selectedIds.includes(account.id);
                const isDisabled = account.status === 2;

                return (
                  <button
                    key={account.id}
                    onClick={() => !isDisabled && toggleAccount(account.id)}
                    disabled={isDisabled}
                    className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md transition-colors text-left ${
                      isSelected
                        ? "bg-coal/5"
                        : isDisabled
                          ? "opacity-40 cursor-not-allowed"
                          : "hover:bg-slate/5"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded-sm border flex items-center justify-center shrink-0 transition-colors ${
                        isSelected ? "bg-coal border-ink" : "border-slate/30"
                      }`}
                    >
                      {isSelected && <CheckIcon className="w-2.5 h-2.5 text-cream" />}
                    </span>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-medium text-ink truncate">{account.name}</span>
                        <span className={`text-[10px] ${status.color}`}>{status.label}</span>
                      </div>
                      <div className="text-[11px] text-ink/45 mt-0.5">
                        {account.id} · {account.currency}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
            </div>

            {/* Pinned footer — error + actions */}
            <div className="p-6 pt-4 space-y-3">
              {error && (
                <div className="px-3 py-2 rounded-md text-[12px] text-apricot-deep bg-apricot/10/50 border border-apricot/30/60">
                  {error}
                </div>
              )}
              <div className="flex items-center gap-3">
                <button
                  onClick={handleSave}
                  disabled={selectedIds.length === 0 || saving}
                  className="flex-1 px-3 py-2 bg-plum text-on-plum rounded-md text-[13px] font-medium hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {saving ? "Saving…" : "Connect"}
                </button>
                <button
                  onClick={onClose}
                  className="text-[12px] text-slate hover:text-ink transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </>
      </div>
    </div>
    </ModalPortal>
  );
}
