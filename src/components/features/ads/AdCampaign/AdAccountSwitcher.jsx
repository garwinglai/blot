"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon, CheckIcon } from "@heroicons/react/24/outline";

/**
 * Which Meta ad account the Campaigns panel is looking at.
 *
 * `compact` is the panel-title variant: it sits on the title's line, so it drops the
 * filled chip and reads as a quiet control rather than a second heading competing with
 * the real one.
 *
 * ⚠️ IT CARRIES A LABEL AGAIN. The compact variant dropped "Ad Account:" entirely, which
 * kept the row quiet at the cost of the one thing it needed to say: an account name alone
 * ("Blot Studios", "Acme LLC") is just a name on a title row, and an owner with more than
 * one account could not tell what it was scoping. The label is back as a small uppercase
 * caption rather than the full-size prefix, so the row still does not compete with
 * "Campaigns" while saying what the control governs.
 */
// Small uppercase caption. Deliberately quieter than the account name beside it: it is
// there to name the control, not to be read every time.
const COMPACT_LABEL = "shrink-0 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate/70";

export default function AdAccountSwitcher({
  accounts,
  selectedAccountId,
  onSelect,
  isLoading,
  compact = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const selectedAccount = accounts.find((a) => a.id === selectedAccountId);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (isLoading) {
    return <div className={compact ? "h-7 w-32 bg-slate/10 rounded-md animate-pulse" : "h-10 w-48 bg-slate/10 rounded-lg animate-pulse"} />;
  }

  if (!accounts.length) {
    return null;
  }

  // One account is a fact, not a choice — show it, don't offer a menu of one.
  if (accounts.length === 1) {
    return compact ? (
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className={COMPACT_LABEL}>Ad account</span>
        <span className="min-w-0 truncate text-[13px] text-slate" title={accounts[0].name}>
          {accounts[0].name}
        </span>
      </span>
    ) : (
      <div className="flex items-center gap-2 px-3 py-2 bg-slate/5 rounded-lg">
        <span className="text-sm text-slate">Ad Account:</span>
        <span className="text-sm font-medium text-ink">{accounts[0].name}</span>
      </div>
    );
  }

  return (
    <div className="relative min-w-0" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={
          compact
            ? "flex items-center gap-1 min-w-0 max-w-[200px] px-2 py-1 -mr-1 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
            : "flex items-center gap-2 px-3 py-2 bg-slate/5 hover:bg-slate/10 rounded-lg transition-colors"
        }
        aria-label="Switch ad account"
      >
        {compact
          ? <span className={COMPACT_LABEL}>Ad account</span>
          : <span className="text-sm text-slate">Ad Account:</span>}
        <span className={compact ? "min-w-0 truncate text-[13px]" : "text-sm font-medium text-ink"}>
          {selectedAccount?.name || "Select account"}
        </span>
        <ChevronDownIcon
          className={`w-4 h-4 shrink-0 transition-transform ${compact ? "" : "text-slate"} ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute top-full right-0 mt-1 w-64 bg-paper border border-slate/20 rounded-lg shadow-lg z-50 overflow-hidden">
          <div className="py-1">
            {accounts.map((account) => {
              const isSelected = account.id === selectedAccountId;
              return (
                <button
                  key={account.id}
                  onClick={() => {
                    onSelect(account.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-slate/5 transition-colors ${
                    isSelected ? "bg-plum/5" : ""
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-ink truncate">
                      {account.name}
                    </p>
                    <p className="text-xs text-slate">{account.currency}</p>
                  </div>
                  {isSelected && (
                    <CheckIcon className="w-4 h-4 text-plum shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
