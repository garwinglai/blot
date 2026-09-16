import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * The list behind the account switcher.
 *
 * Each account gets a letter tile so two accounts are told apart by shape before they
 * are read. The chosen one wears solid plum, the same mark the rail gives the signed-in
 * face, and the rest stay neutral so plum means "this one" rather than decoration.
 *
 * ⚠️ CURRENCY SHOWS ONLY WHEN IT DIFFERS. Two USD accounts both saying "USD" is a line
 * that tells the owner nothing. Once one of them is CAD, it is the line that stops them
 * reading a budget in the wrong money, so then every row carries it.
 *
 * Names wrap rather than truncate: this list exists to tell accounts apart, and the end
 * of a long name is usually the part that differs.
 */
function initialOf(name) {
  return Array.from((name || "").trim())[0]?.toUpperCase() || "#";
}

export default function AdAccountMenu({ accounts, selectedAccountId, onSelect }) {
  const mixedCurrency = new Set(accounts.map((a) => a.currency)).size > 1;

  return (
    <div
      role="listbox"
      aria-label="Ad accounts"
      className="absolute left-0 top-full z-50 mt-1.5 max-h-80 w-max min-w-[15rem] max-w-[22rem] overflow-y-auto rounded-xl border border-silver bg-raised p-1 shadow-lg"
    >
      {accounts.map((account) => {
        const isSelected = account.id === selectedAccountId;
        return (
          <button
            key={account.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => onSelect(account.id)}
            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-ink/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/60"
          >
            <span
              aria-hidden="true"
              className={`grid h-7 w-7 shrink-0 place-items-center rounded-md text-[12px] font-semibold ${
                isSelected ? "bg-plum text-on-plum" : "bg-ink/5 text-slate"
              }`}
            >
              {initialOf(account.name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block break-words text-[13px] font-medium text-ink">{account.name}</span>
              {mixedCurrency && <span className="block text-[11px] text-slate">{account.currency}</span>}
            </span>
            {isSelected && <CheckIcon className="h-4 w-4 shrink-0 text-plum" strokeWidth={2} />}
          </button>
        );
      })}
    </div>
  );
}
