"use client";

/**
 * One section of the strategy: a heading, then the one sentence the section exists
 * to prove, then the evidence.
 *
 * ⚠️ The heading is body-face, not a mono eyebrow like CompetitorReport's.
 * Mono uppercase is reserved for genuine data labels (the fact column, the
 * roadmap's day markers); repeated as a section heading it stops reading as a
 * heading at all.
 *
 * ⚠️ No card wrapper. This is a document that argues, not a form that
 * collects, so structure is whitespace and one hairline rather than a
 * bordered card.
 */
export default function ReportSection({ heading, claim, children, emphasis = false }) {
  return (
    <section className={emphasis ? "border-t border-silver/20 pt-10" : "border-t border-silver/20 pt-8"}>
      {heading && (
        <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.005em] text-ink">
          {heading}
        </h2>
      )}
      {claim && (
        <p className="mt-2 max-w-[58ch] text-[13.5px] leading-relaxed text-slate">{claim}</p>
      )}
      {children && <div className={claim ? "mt-6" : "mt-5"}>{children}</div>}
    </section>
  );
}
