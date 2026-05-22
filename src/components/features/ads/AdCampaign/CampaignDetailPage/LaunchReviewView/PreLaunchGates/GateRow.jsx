"use client";

/**
 * Shared visual chrome for every pre-launch gate row. Three states:
 *   - ok=true: green check + brief detail
 *   - hard fail (severity='hard', ok=false): red block + CTA link
 *   - soft fail (severity='soft', ok=false): amber warning + optional CTA
 *
 * Child components pass in title/detail/cta/severity/ok. This component
 * doesn't read from any hook — pure presentation.
 */
export default function GateRow({
  title,
  detail,
  ok,
  severity = "hard",
  cta = null,
  children = null,
}) {
  const tone = ok ? "ok" : severity === "hard" ? "hard" : "soft";
  const palette =
    tone === "ok"
      ? { bg: "bg-emerald-500/5", border: "border-emerald-500/30", icon: "text-emerald-600", title: "text-ink" }
      : tone === "hard"
      ? { bg: "bg-apricot/5", border: "border-apricot/40", icon: "text-apricot-deep", title: "text-ink" }
      : { bg: "bg-amber-100/40", border: "border-amber-300/50", icon: "text-amber-700", title: "text-ink" };

  return (
    <div className={`rounded-lg border ${palette.border} ${palette.bg} p-3 flex items-start gap-3`}>
      <Icon tone={tone} className={`shrink-0 mt-0.5 ${palette.icon}`} />
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] font-semibold ${palette.title}`}>{title}</p>
        {detail && <p className="text-[12px] text-slate leading-snug mt-0.5">{detail}</p>}
        {children}
      </div>
      {cta && !ok && (
        <CtaButton cta={cta} tone={tone} />
      )}
    </div>
  );
}

function Icon({ tone, className }) {
  if (tone === "ok") {
    return (
      <svg className={`w-5 h-5 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
        <path d="M5 13l4 4L19 7" />
      </svg>
    );
  }
  if (tone === "hard") {
    return (
      <svg className={`w-5 h-5 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v4M12 16h.01" />
      </svg>
    );
  }
  return (
    <svg className={`w-5 h-5 ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M12 9v4M12 17h.01M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    </svg>
  );
}

function CtaButton({ cta, tone }) {
  const className =
    tone === "hard"
      ? "text-[12px] font-medium bg-apricot-deep text-paper hover:bg-apricot-deep/90"
      : "text-[12px] font-medium bg-amber-700 text-paper hover:bg-amber-700/90";

  if (cta.href) {
    const isExternal = /^https?:/.test(cta.href);
    return (
      <a
        href={cta.href}
        target={isExternal ? "_blank" : undefined}
        rel={isExternal ? "noreferrer noopener" : undefined}
        className={`px-3 py-1.5 rounded-md shrink-0 whitespace-nowrap transition-colors ${className}`}
      >
        {cta.label}
      </a>
    );
  }
  // In-app CTA without a path — render disabled button so the user knows
  // the action exists (the parent panel may add a click handler later).
  return (
    <span className={`px-3 py-1.5 rounded-md shrink-0 whitespace-nowrap opacity-70 ${className}`}>
      {cta.label}
    </span>
  );
}
