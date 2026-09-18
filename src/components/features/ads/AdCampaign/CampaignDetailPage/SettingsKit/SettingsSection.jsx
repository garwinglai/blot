"use client";

/**
 * A group of settings under the heading Meta gives it — Conversion, Budget &
 * schedule, Audience, Placements, Optimization & delivery.
 *
 * The headings are Meta's on purpose: a buyer who has used Ads Manager already
 * knows where to look, so recognition does the work that reading used to.
 */
export default function SettingsSection({ title, children }) {
  return (
    <section className="border-t border-silver pt-4">
      <h3 className="mb-3 text-[14px] font-semibold text-ink">{title}</h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}
