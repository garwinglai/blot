"use client";

/**
 * A long field shown as text, edited in a drawer. Clicking anywhere on it opens the editor, the
 * same gesture as a Business Context row. Empty, it says what to add instead of showing a box.
 */
export default function FieldPreview({ value, label, emptyText, onOpen }) {
  const text = value?.trim();
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Edit ${label}`}
      className="w-full rounded-md border border-silver/60 bg-paper px-3 py-2 text-left text-sm leading-relaxed transition-colors hover:border-plum/50"
    >
      {text
        ? <span className="line-clamp-4 whitespace-pre-line text-ink">{text}</span>
        : <span className="text-slate">{emptyText}</span>}
    </button>
  );
}
