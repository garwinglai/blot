"use client";

// Shared chrome for every pre-launch gate row. One neutral row style, two
// icon states — filled plum check for pass, empty slate-outlined circle for
// unchecked. Kept on-brand: no apricot, no grape, no severity coloring.
// CTA accepts either an href (external link) or an onClick (in-app action),
// with optional loading state for async actions.
//
// ⚠️ `locked` (the plan is already pushed) STRIPS EVERY ACTION, AND IT IS
// ENFORCED HERE ON PURPOSE. Callers spread the raw gate object — `<GateRow
// {...gate} />` — and that object carries its own `cta` from the checks API, so
// a gate that merely declined to pass one still renders the API's. Post-push
// this list is a record of what shipped, not a to-do; the account-level repairs
// (a deleted pixel, a lapsed card) belong to the live campaign's own surfaces.
export default function GateRow({
  title,
  detail,
  ok,
  cta = null,
  action = null,
  locked = false,
  children = null,
}) {
  const rowAction = locked ? null : action;
  const rowCta = locked ? null : cta;
  return (
    <div className="rounded-lg border border-ink/10 bg-coal/[0.02] p-3 flex items-start gap-3">
      <Icon ok={ok} />
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold text-ink">{title}</p>
        {detail && <p className="text-[12px] text-slate leading-snug mt-0.5">{detail}</p>}
        {children}
      </div>
      {/* Right-aligned, vertically centered secondary action for passed rows
          (e.g. Change pixel). cta stays reserved for unchecked rows. */}
      {rowAction && <div className="self-center shrink-0">{rowAction}</div>}
      {rowCta && !ok && <CtaButton cta={rowCta} />}
    </div>
  );
}

function Icon({ ok }) {
  if (ok) {
    return (
      <div className="shrink-0 mt-0.5 w-5 h-5 rounded-full bg-plum flex items-center justify-center">
        <svg className="w-3 h-3 text-cream" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
          <path d="M5 13l4 4L19 7" />
        </svg>
      </div>
    );
  }
  return (
    <div className="shrink-0 mt-0.5 w-5 h-5 rounded-full border border-slate/40" />
  );
}

function CtaButton({ cta }) {
  const className =
    "text-[12px] font-medium bg-plum/10 text-plum hover:bg-plum/20 px-3 py-1.5 rounded-md shrink-0 whitespace-nowrap transition-colors";

  if (cta.onClick) {
    return (
      <button
        type="button"
        onClick={cta.onClick}
        disabled={cta.loading || cta.disabled}
        className={`${className} inline-flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed`}
      >
        {cta.loading && (
          <span className="w-3 h-3 rounded-full border-2 border-plum border-t-transparent animate-spin" />
        )}
        {cta.loading && cta.loadingLabel ? cta.loadingLabel : cta.label}
      </button>
    );
  }

  if (cta.href) {
    const isExternal = /^https?:/.test(cta.href);
    return (
      <a
        href={cta.href}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noreferrer noopener" : undefined}
        className={className}
      >
        {cta.label}
      </a>
    );
  }

  // In-app CTA without a path or handler — render disabled so the user knows
  // the action exists but isn't wired yet.
  return (
    <span className={`${className} opacity-70`}>{cta.label}</span>
  );
}
