"use client";

/**
 * One section of the strategy: a heading, then the one sentence the section exists
 * to prove, then the evidence.
 *
 * ⚠️ THE HEADING IS BODY-FACE, NOT A MONO EYEBROW, AND THAT WAS A CORRECTION. The
 * first pass borrowed CompetitorReport's 10.5px mono uppercase eyebrow. On that
 * surface it labels one or two figures; here it ran six times down a single column
 * and stopped reading as a heading at all — the page had no level between its title
 * and its body, so nothing anchored the eye. Mono uppercase is now reserved for the
 * two places it is genuinely a data LABEL: the fact column and the roadmap's day
 * markers.
 *
 * ⚠️ AND THERE IS NO CARD. The previous version wrapped every section in
 * `rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper`, which is
 * the Campaign SETTINGS form's motif one click away. A document that argues should
 * not borrow the chrome of a form that collects. Structure here is whitespace and
 * one hairline.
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
