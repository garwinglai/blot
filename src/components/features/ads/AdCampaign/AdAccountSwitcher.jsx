"use client";

import { useState, useRef, useEffect } from "react";
import { ChevronDownIcon, CheckIcon } from "@heroicons/react/24/outline";

export default function AdAccountSwitcher({
  accounts,
  selectedAccountId,
  onSelect,
  isLoading,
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
    return (
      <div className="h-10 w-48 bg-slate/10 rounded-lg animate-pulse" />
    );
  }

  if (!accounts.length) {
    return null;
  }

  // If only one account, just show it without dropdown
  if (accounts.length === 1) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 bg-slate/5 rounded-lg">
        <span className="text-sm text-slate">Ad Account:</span>
        <span className="text-sm font-medium text-ink">{accounts[0].name}</span>
      </div>
    );
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 px-3 py-2 bg-slate/5 hover:bg-slate/10 rounded-lg transition-colors"
      >
        <span className="text-sm text-slate">Ad Account:</span>
        <span className="text-sm font-medium text-ink">
          {selectedAccount?.name || "Select account"}
        </span>
        <ChevronDownIcon
          className={`w-4 h-4 text-slate transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-64 bg-paper border border-slate/20 rounded-lg shadow-lg z-50 overflow-hidden">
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
