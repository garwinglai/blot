"use client";

// The offer: the deal the ads actually run.
//
// ⚠️ NOT A META SETTING AT ANY LEVEL. Nothing under services/meta reads
// `plan_data.offer`. It feeds the creative copy and the economics, which is why
// it reads on the plan beside the numbers it moves rather than on the settings
// pages, where every field is one written to Meta.
//
// Read-only by design: the offer changes in chat, so Blot recomputes the
// economics in the same turn instead of leaving a stale margin on screen.
export default function OfferNote({ offer }) {
  const summary = buildOfferSummary(offer);
  if (!summary) return null;
  // Stands on its own under the angles now, not as a cell in the Summary grid that used to
  // hold it, so it carries no table rule of its own.
  return (
    <div className="mt-4">
      <p className="text-[12px] text-slate">Offer</p>
      <p className="mt-0.5 max-w-[60ch] text-[15px] font-medium leading-snug text-ink">{summary.value}</p>
      {summary.note && <p className="mt-0.5 text-[12px] leading-relaxed text-slate">{summary.note}</p>}
    </div>
  );
}

// Value is the buyer-facing copy; the note carries what it costs — margin
// trimmed, order-size lift, who is eligible.
function buildOfferSummary(offer) {
  if (!offer || !offer.description) return null;
  const econ = offer.economics || null;
  const parts = [];
  if (econ?.applied) {
    if (econ.base_margin_pct != null && econ.margin_pct != null && econ.margin_pct !== econ.base_margin_pct) {
      parts.push(`Trims margin ${Math.round(econ.base_margin_pct)}% to ${Math.round(econ.margin_pct)}%`);
    }
    if (econ.aov_delta_pct) {
      const dir = econ.aov_delta_pct > 0 ? "Lifts" : "Lowers";
      parts.push(`${dir} typical order about ${Math.abs(Math.round(econ.aov_delta_pct))}%`);
    }
  }
  if (offer.new_customer_only) parts.push("New customers only");
  return { value: offer.description, note: parts.length ? parts.join(" · ") : null };
}
