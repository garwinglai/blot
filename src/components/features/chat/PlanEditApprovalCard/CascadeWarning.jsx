"use client";

const SEVERITY_LABELS = {
  structure_change: "Campaign structure",
  budget_type_change: "Budget type",
  optimization_change: "Optimization event",
  creative_change: "Creative format",
};

export default function CascadeWarning({ cascadedChanges, requiresMetaRecreation }) {
  if (!cascadedChanges?.length) return null;

  return (
    <div className="mt-3 p-3 rounded-lg bg-amber-50 border border-amber-200/60">
      <p className="text-[12px] font-medium text-amber-800 mb-2">This change also affects:</p>
      <ul className="space-y-1">
        {cascadedChanges.map((change, i) => (
          <li key={i} className="text-[12px] text-amber-700">
            <span className="font-medium">{SEVERITY_LABELS[change.severity] || change.field}:</span>{" "}
            {change.reason}
          </li>
        ))}
      </ul>
      {requiresMetaRecreation && (
        <p className="mt-2 text-[11px] text-amber-800 font-medium">
          Your campaigns are live on Meta. This structural change requires archiving existing campaigns and creating new ones.
        </p>
      )}
    </div>
  );
}
