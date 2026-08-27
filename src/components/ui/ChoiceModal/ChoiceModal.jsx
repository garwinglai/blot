"use client";

import Modal from "../Modal/Modal";
import Button from "../Button/Button";
import ChoiceOption from "./ChoiceOption";
import ChoiceDetail from "./ChoiceDetail";

/**
 * The one shape every "pick one of these" step uses: a title, a radio list on
 * the left, the highlighted option's explanation on the right, and Cancel /
 * Continue in the footer.
 *
 * ⚠️ THE SPLIT IS THE POINT. A stacked radio card has to fit its reason under
 * its label, so either the reason gets cut to a line or the list stops being
 * scannable. Meta's own objective picker solves it this way and users arrive
 * already knowing how to read it. Continue stays disabled until something is
 * selected — an enabled button that does nothing teaches people to distrust
 * every other button on the screen.
 *
 * @param {Array} options — [{ key, label, sublabel?, media?, icon?, detail?, disabled? }]
 *   `detail` is the right column: { heading, body, goodFor?, media?, facts? }.
 * @param {string|null} value — selected option key
 * @param {function} onChange — (key) => void
 * @param {function} onCancel — Cancel, backdrop, Escape, and the X all land here
 * @param {function} onContinue — only reachable with a selection
 * @param {ReactNode} [leftFooter] — under the list, e.g. "+ Product"
 * @param {ReactNode} [emptyState] — replaces the whole body when options is empty
 */
export default function ChoiceModal({
  isOpen,
  title,
  description,
  options = [],
  value = null,
  onChange,
  onCancel,
  onContinue,
  continueLabel = "Continue",
  cancelLabel = "Cancel",
  // Extra gate on top of "something is selected" — e.g. an editor where the
  // selection hasn't actually moved off the stored value.
  continueDisabled = false,
  busy = false,
  error = null,
  leftFooter = null,
  emptyState = null,
  detailPlaceholder = null,
  isLoading = false,
}) {
  const selected = options.find((o) => o.key === value) || null;
  const showEmpty = !isLoading && options.length === 0 && emptyState;

  const footer = (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0 text-[12px] text-apricot">{error}</div>
      <div className="flex items-center gap-2 shrink-0">
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={onContinue}
          disabled={!selected || continueDisabled || busy}
          loading={busy}
        >
          {continueLabel}
        </Button>
      </div>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={busy ? () => {} : onCancel}
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      title={title}
      showCloseButton
      maxWidth="max-w-3xl"
      heightClass="max-h-[85vh]"
      footer={footer}
    >
      {description && (
        <p className="text-[13px] text-slate leading-relaxed mb-4">{description}</p>
      )}

      {showEmpty ? (
        emptyState
      ) : (
        // Stacks on a narrow viewport: the detail column drops below the list
        // rather than squeezing to an unreadable measure.
        <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <div className="space-y-2" role="radiogroup" aria-label={title}>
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
                      disabled={busy || o.disabled}
                    />
                  ))}
            </div>
            {leftFooter && <div className="mt-3">{leftFooter}</div>}
          </div>
          <div className="min-w-0 sm:border-l sm:border-slate/10 sm:pl-6">
            <ChoiceDetail detail={selected?.detail} placeholder={detailPlaceholder} />
          </div>
        </div>
      )}
    </Modal>
  );
}
