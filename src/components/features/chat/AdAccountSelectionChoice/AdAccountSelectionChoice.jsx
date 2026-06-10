"use client";

import { ChoiceList, ChoiceRow } from "@/components/features/chat/ChoiceList";

export default function AdAccountSelectionChoice({ accounts = [], onSelect, onCancel, disabled }) {
  if (!accounts.length) return null;

  return (
    <div className="flex flex-col gap-2">
      <ChoiceList label="Choose an ad account">
        {accounts.map((account) => (
          <ChoiceRow
            key={account.id}
            title={account.name}
            disabled={disabled}
            onSelect={() => onSelect?.({ id: account.id, name: account.name })}
          >
            <span className="text-[13px] leading-snug text-slate/60">
              {account.id}
              {account.currency ? ` · ${account.currency}` : ""}
            </span>
          </ChoiceRow>
        ))}
      </ChoiceList>
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          disabled={disabled}
          className={`self-start text-sm text-slate hover:text-ink transition-colors duration-150 ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
        >
          Never mind
        </button>
      )}
    </div>
  );
}
