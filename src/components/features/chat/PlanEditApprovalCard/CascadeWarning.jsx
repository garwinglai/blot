"use client";

const SEVERITY_LABELS = {
  structure_change: "Campaign structure",
  budget_type_change: "Budget type",
  optimization_change: "Optimization event",
  creative_change: "Creative format",
};

const RETHINK_LABELS = {
  ad_set_count: "Ad sets",
  ad_count: "Ads",
  optimization_event: "Optimization event",
};

const EVENT_LABELS = {
  PURCHASE: "Purchase",
  ADD_TO_CART: "Add to cart",
  INITIATE_CHECKOUT: "Checkout",
  VIEW_CONTENT: "View content",
  LINK_CLICK: "Link click",
  LEAD: "Lead",
};

function fmtValue(field, value) {
  if (field === "optimization_event") return EVENT_LABELS[value] || value;
  return value;
}

/**
 * Merge every advisory source into one deduped "what you need to know" list:
 * Blot's numeric reasoning, real downstream cascades, the live-campaign recreation
 * caveat, advisory (non-applyable) suggestions, and viability warnings. Same
 * sentence said twice by two different generators collapses to one line.
 */
function buildKnowNotes({ reasoning, cascadedChanges, requiresMetaRecreation, suggestions, warnings }) {
  const notes = [];
  const push = (text, label) => {
    const t = (text || "").toString().trim();
    if (t) notes.push({ label: label || null, text: t });
  };

  push(reasoning);
  for (const c of cascadedChanges || []) push(c.reason, SEVERITY_LABELS[c.severity] || null);
  if (requiresMetaRecreation) {
    push("Your campaigns are live on Meta, so this structural change means archiving the current ones and building new ones.");
  }
  for (const s of suggestions || []) {
    if (s.apply) continue; // applyable ones render as a checklist, not a note
    push(s.reason || `${fmtValue(s.field, s.from)} → ${fmtValue(s.field, s.to)}`, RETHINK_LABELS[s.field] || null);
  }
  for (const w of warnings || []) push(w);

  const seen = new Set();
  return notes.filter((n) => {
    const key = n.text.replace(/\s+/g, " ").trim().toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Renders the advisory tail of the plan-edit card as two clean zones:
 *  - "What you need to know" — one deduped block of every caveat.
 *  - "Blot also recommends" — opt-in checklist of genuinely applyable follow-ons.
 */
export default function CascadeWarning({
  reasoning,
  cascadedChanges,
  requiresMetaRecreation,
  suggestions,
  warnings,
  rethinkChecked = {},
  onToggleRethink = null,
  tone = "plum",
}) {
  const notes = buildKnowNotes({ reasoning, cascadedChanges, requiresMetaRecreation, suggestions, warnings });
  const applyable = (suggestions || []).map((s, i) => ({ s, i })).filter(({ s }) => !!s.apply);
  if (notes.length === 0 && applyable.length === 0) return null;

  const headColor = tone === "apricot" ? "text-apricot-deep/80" : "text-slate/60";

  return (
    <>
      {notes.length > 0 && (
        <div className="mt-3 pt-3 border-t border-slate/10">
          <p className={`text-[10px] font-semibold uppercase tracking-[0.12em] ${headColor} mb-2`}>
            What you need to know
          </p>
          <div className="space-y-2">
            {notes.map((n, i) => (
              <p key={i} className="text-[12px] text-ink/70 leading-relaxed">
                {n.label && <span className="font-medium text-ink/90">{n.label}: </span>}
                {n.text}
              </p>
            ))}
          </div>
        </div>
      )}

      {applyable.length > 0 && onToggleRethink && (
        <div className="mt-3 p-3 rounded-lg bg-plum/6 border border-plum/25">
          <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-plum/70 mb-2">Blot also recommends</p>
          <ul className="space-y-2">
            {applyable.map(({ s, i }) => (
              <li key={i}>
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rethinkChecked[i] !== false}
                    onChange={() => onToggleRethink(i)}
                    className="mt-0.5 accent-plum"
                  />
                  <span>
                    <span className="text-[12px] text-ink/75">
                      <span className="font-medium text-ink/90">{RETHINK_LABELS[s.field] || s.field}:</span>{" "}
                      {fmtValue(s.field, s.from)} → {fmtValue(s.field, s.to)}
                    </span>
                    {s.reason && <span className="block text-[11px] text-ink/55 mt-0.5">{s.reason}</span>}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
