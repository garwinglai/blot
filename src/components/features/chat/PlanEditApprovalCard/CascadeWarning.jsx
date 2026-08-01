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

export default function CascadeWarning({
  cascadedChanges,
  requiresMetaRecreation,
  rethinkSuggestions,
  rethinkChecked = {},
  onToggleRethink = null,
  rethinkWarnings,
}) {
  const hasCascade = cascadedChanges?.length > 0;
  const hasRethink = rethinkSuggestions?.length > 0;
  const hasWarnings = rethinkWarnings?.length > 0;
  if (!hasCascade && !hasRethink && !hasWarnings) return null;

  return (
    <>
      {hasCascade && (
        <div className="mt-3 p-3 rounded-lg bg-apricot/8 border border-apricot/30">
          <p className="text-[12px] font-medium text-apricot-deep mb-2">This change also affects:</p>
          <ul className="space-y-1">
            {cascadedChanges.map((change, i) => (
              <li key={i} className="text-[12px] text-ink/75">
                <span className="font-medium text-ink/90">{SEVERITY_LABELS[change.severity] || change.field}:</span>{" "}
                {change.reason}
              </li>
            ))}
          </ul>
          {requiresMetaRecreation && (
            <p className="mt-2 text-[11px] text-apricot-deep font-medium">
              Your campaigns are live on Meta. This structural change requires archiving existing campaigns and creating new ones.
            </p>
          )}
        </div>
      )}

      {hasRethink && (
        <div className="mt-3 p-3 rounded-lg bg-plum/6 border border-plum/25">
          <p className="text-[12px] font-medium text-plum mb-2">A couple of things I'd also suggest</p>
          <ul className="space-y-2">
            {rethinkSuggestions.map((s, i) => {
              const applyable = !!s.apply;
              const checked = rethinkChecked[i] !== false;
              const body = (
                <>
                  <span className="text-[12px] text-ink/75">
                    <span className="font-medium text-ink/90">{RETHINK_LABELS[s.field] || s.field}:</span>{" "}
                    {fmtValue(s.field, s.from)} → {fmtValue(s.field, s.to)}
                  </span>
                  {s.reason && <span className="block text-[11px] text-ink/55 mt-0.5">{s.reason}</span>}
                  {!applyable && (
                    <span className="block text-[11px] text-ink/45 mt-0.5 italic">
                      Want me to set this up? It needs new ads.
                    </span>
                  )}
                </>
              );
              return (
                <li key={i}>
                  {applyable && onToggleRethink ? (
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleRethink(i)}
                        className="mt-0.5 accent-plum"
                      />
                      <span>{body}</span>
                    </label>
                  ) : (
                    <div className="pl-6">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {hasWarnings && (
        <div className="mt-3 p-3 rounded-lg bg-apricot/8 border border-apricot/30">
          <p className="text-[12px] font-medium text-apricot-deep mb-1">Worth noting</p>
          {rethinkWarnings.map((w, i) => (
            <p key={i} className="text-[12px] text-ink/75">{w}</p>
          ))}
        </div>
      )}
    </>
  );
}
