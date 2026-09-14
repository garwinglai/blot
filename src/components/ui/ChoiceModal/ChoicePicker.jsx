"use client";

import ChoiceOption from "./ChoiceOption";
import ChoiceDetail from "./ChoiceDetail";

/**
 * The body of a "pick one of these": the list on the left, the highlighted
 * option's reason on the right.
 *
 * ⚠️ Lives apart from ChoiceModal because the same choice is sometimes not a
 * modal. Picking a campaign's objective renders on the campaign page itself
 * (a modal there would cover the chat, and the owner should be able to ask
 * Blot about the options while looking at them), reusing this component so the
 * two stay identical.
 *
 * @param {Array} options — [{ key, label, sublabel?, media?, icon?, detail?, disabled? }]
 * @param {ReactNode} [leftFooter] — under the list, e.g. "+ Product"
 * @param {ReactNode} [emptyState] — replaces the whole body when options is empty
 */
export default function ChoicePicker({
  options = [],
  value = null,
  onChange,
  disabled = false,
  isLoading = false,
  leftFooter = null,
  emptyState = null,
  detailPlaceholder = null,
  label,
}) {
  const selected = options.find((o) => o.key === value) || null;

  if (!isLoading && options.length === 0 && emptyState) return emptyState;

  return (
    // Stacks on a narrow container: the detail column drops below the list
    // rather than squeezing to an unreadable measure.
    <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="space-y-2" role="radiogroup" aria-label={label}>
          {isLoading
            ? [0, 1, 2].map((i) => (
                <div key={i} className="h-14 rounded-lg bg-slate/8 animate-pulse" />
              ))
            : options.map((o) => (
                <ChoiceOption
                  key={o.key}
                  option={o}
                  selected={o.key === value}
                  onSelect={() => onChange?.(o.key)}
                  disabled={disabled || o.disabled}
                />
              ))}
        </div>
        {leftFooter && <div className="mt-3">{leftFooter}</div>}
      </div>
      <div className="min-w-0 sm:border-l sm:border-slate/10 sm:pl-6">
        <ChoiceDetail detail={selected?.detail} placeholder={detailPlaceholder} />
      </div>
    </div>
  );
}
