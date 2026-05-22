"use client";

/**
 * Shared row chrome for every TodolistRow.
 *
 * Provides:
 *   - leading checkmark (filled / empty)
 *   - row title + value summary
 *   - lock toggle on the right
 *   - read-only treatment when locked
 *   - optional inline action button (e.g. "Pick from library")
 *
 * Children render the editor body (input, dropdown, asset picker, etc.).
 * When `locked` is true, RowShell wraps children in an aria-disabled
 * container with pointer-events:none — matches the "Read-only when locked"
 * UX decision (Phase 5C).
 */
export default function RowShell({
  title,
  summary,
  filled,
  locked,
  onLockToggle,
  children,
  inlineAction = null,
}) {
  return (
    <div className="px-6 py-4 group">
      <div className="flex items-start gap-3">
        <Checkmark filled={filled} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5">
            <p className={`text-[12px] font-semibold uppercase tracking-wide ${filled ? "text-ink" : "text-slate"}`}>
              {title}
            </p>
            {summary && (
              <p className="text-[12px] text-slate/70 truncate">— {summary}</p>
            )}
            <div className="ml-auto flex items-center gap-2">
              {inlineAction}
              <LockButton locked={locked} onClick={onLockToggle} />
            </div>
          </div>
          <div
            className={locked ? "opacity-50 pointer-events-none select-none" : ""}
            aria-disabled={locked || undefined}
          >
            {children}
          </div>
          {locked && (
            <p className="text-[10px] text-slate/60 mt-1 italic">
              Locked. Click the lock to edit.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Checkmark({ filled }) {
  if (filled) {
    return (
      <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 shrink-0 mt-0.5">
        <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M5 13l4 4L19 7" />
        </svg>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center justify-center w-5 h-5 rounded-full border border-slate/25 shrink-0 mt-0.5" />
  );
}

function LockButton({ locked, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[11px] inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors ${
        locked
          ? "border-plum text-plum bg-plum/10"
          : "border-transparent text-slate hover:bg-slate/5"
      }`}
      aria-label={locked ? "Unlock row" : "Lock row"}
    >
      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        {locked ? (
          <>
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </>
        ) : (
          <>
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 9.9-1" />
          </>
        )}
      </svg>
      {locked ? "Locked" : ""}
    </button>
  );
}
