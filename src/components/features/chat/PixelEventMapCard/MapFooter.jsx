"use client";

/** How many are answered, and the two ways out: save the answers, or skip mapping. */
export default function MapFooter({ settled, answered, total, busy, locked, canSave, onSkip, onSave }) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-ink/10 px-3 py-2.5">
      <span className="text-[12px] text-slate">
        {settled === "saved" ? "Saved."
          : settled === "skipped" ? "Mapping skipped."
            : `${answered} of ${total} answered`}
      </span>
      {!settled && (
        <span className="flex items-center gap-2">
          <button
            type="button"
            onClick={onSkip}
            disabled={busy || locked}
            className="cursor-pointer text-[12px] text-slate transition-colors hover:text-ink disabled:cursor-default disabled:opacity-50"
          >
            Skip mapping
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave || busy || locked}
            className="cursor-pointer rounded-md bg-plum px-3 py-1.5 text-[12px] font-medium text-on-plum transition-colors hover:bg-plum/90 disabled:cursor-default disabled:bg-slate/30"
          >
            {busy ? "Saving" : "Save"}
          </button>
        </span>
      )}
    </div>
  );
}
