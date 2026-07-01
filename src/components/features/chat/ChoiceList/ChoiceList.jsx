"use client";

// Shared single-select option list for chat choice pickers (audience, budget,
// product images, campaign, ad account). One brand-aligned radio row so every
// picker reads the same and the brand lives in one place. Each picker stays a
// thin wrapper that maps its options to <ChoiceRow>.

export function ChoiceList({ children, label, className = "" }) {
  return (
    <div
      className={`mt-4 flex flex-col rounded-lg border border-silver/40 overflow-hidden divide-y divide-silver/25 ${className}`}
      role="group"
      aria-label={label}
    >
      {children}
    </div>
  );
}

export function ChoiceRow({
  onSelect,
  disabled,
  title,
  description,
  trailing,
  children,
}) {
  return (
    <button
      type="button"
      onClick={() => !disabled && onSelect?.()}
      disabled={disabled}
      className={`group w-full flex items-start gap-3 px-4 py-3.5 text-left transition-colors duration-150 ${
        disabled
          ? "cursor-not-allowed opacity-60"
          : "hover:bg-slate/5 active:bg-slate/10"
      }`}
    >
      <span
        className={`mt-0.5 shrink-0 w-4 h-4 rounded-full border transition-colors ${
          disabled ? "border-silver/50" : "border-slate/40 group-hover:border-plum"
        }`}
        aria-hidden
      />
      <span className="flex flex-col gap-0.5 min-w-0 flex-1">
        <span
          className={`text-[15px] font-medium leading-snug truncate ${
            disabled ? "text-slate" : "text-ink"
          }`}
        >
          {title}
        </span>
        {description && (
          <span className="text-[13px] leading-snug text-slate">{description}</span>
        )}
        {children}
      </span>
      {trailing && <span className="shrink-0 ml-2 self-center">{trailing}</span>}
    </button>
  );
}

// Quiet, on-brand status: a small dot + sentence-case label, no loud pill.
// Active reads in the brand accent (plum), everything paused/other stays muted.
export function StatusDot({ status }) {
  const normalized = (status || "").toUpperCase();
  const isActive = normalized === "ACTIVE";
  const label = normalized
    ? normalized.charAt(0) + normalized.slice(1).toLowerCase()
    : null;
  if (!label) return null;
  return (
    <span className="flex items-center gap-1.5 text-slate">
      <span
        className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-plum" : "bg-slate/40"}`}
        aria-hidden
      />
      {label}
    </span>
  );
}
