"use client";

/**
 * A group of settings under the heading Meta gives it — Conversion, Budget &
 * schedule, Audience, Placements, Optimization & delivery.
 *
 * ⚠️ SPACE SEPARATES, THE RULE ONLY CONFIRMS. A full-strength divider between
 * every section competed with the settings it was grouping, so the rule is a
 * hairline now and the gap above it does the work.
 *
 * The headings are Meta's on purpose: a buyer who has used Ads Manager already
 * knows where to look, so recognition does the work that reading used to.
 */
export default function SettingsSection({ title, children }) {
  return (
    <section className="border-t border-hairline pt-5">
      <h3 data-section-title className="mb-3.5 text-[14px] font-semibold text-ink">{title}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
