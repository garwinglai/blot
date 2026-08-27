"use client";

import Modal from "../Modal/Modal";
import Button from "../Button/Button";
import ChoicePicker from "./ChoicePicker";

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
      // ⚠️ ONE FIXED SIZE, NOT max-h. Sized to content, the box grew and shrank
      // as you moved between options and between steps — the Continue button
      // walked up and down the screen under the cursor, and a two-step flow
      // looked like two different modals. A choice reads as one decision, so it
      // gets one frame. Capped against short viewports; the body scrolls when a
      // list outgrows it.
      heightClass="h-[min(520px,85vh)]"
      footer={footer}
    >
      {description && (
        <p className="text-[13px] text-slate leading-relaxed mb-4">{description}</p>
      )}
      <ChoicePicker
        options={options}
        value={value}
        onChange={onChange}
        disabled={busy}
        isLoading={isLoading}
        leftFooter={leftFooter}
        emptyState={emptyState}
        detailPlaceholder={detailPlaceholder}
        label={title}
      />
    </Modal>
  );
}
