"use client";

// The fix-it button on a failing launch check. Either an in-app action
// (onClick, with an optional loading label) or a link out to Meta.
export default function GateCta({ cta }) {
  const className =
    "text-[12px] font-medium bg-plum/10 text-plum hover:bg-plum/20 px-3 py-1.5 rounded-md shrink-0 whitespace-nowrap transition-colors self-center";

  if (cta.onClick) {
    return (
      <button
        type="button"
        onClick={cta.onClick}
        disabled={cta.loading || cta.disabled}
        className={`${className} inline-flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-60`}
      >
        {cta.loading && (
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-plum border-t-transparent" />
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
  return <span className={`${className} opacity-70`}>{cta.label}</span>;
}
