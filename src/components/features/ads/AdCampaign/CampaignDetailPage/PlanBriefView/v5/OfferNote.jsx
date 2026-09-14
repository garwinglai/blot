"use client";

// The offer (the deal the ads run), shown as a footer on the product card.
//
// ⚠️ Not a Meta setting at any level. Nothing under services/meta reads
// `plan_data.offer`. It feeds the creative copy and the economics only, so it
// sits with the product whose price it moves, not in the Campaign setup table
// where every row is a field written to Meta.
//
// Read-only by design: the offer changes in chat, so Blot recomputes the
// economics in the same turn instead of leaving a stale margin on screen.
export default function OfferNote({ offer }) {
  const summary = buildOfferSummary(offer);
  if (!summary) return null;
  return (
    <div className="px-4 py-3 border-t border-slate/10">
      <p className="text-[12px] text-slate uppercase tracking-wide">Offer</p>
      <p className="text-[13px] text-ink mt-0.5 leading-relaxed">{summary.value}</p>
      {summary.note && <p className="text-[12px] text-slate mt-1 leading-relaxed">{summary.note}</p>}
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
