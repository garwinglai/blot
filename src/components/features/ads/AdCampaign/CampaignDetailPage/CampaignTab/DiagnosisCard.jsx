"use client";

const SEVERITY_DOTS = {
  critical: "bg-red-600",
  warning: "bg-red-500",
  watch: "bg-amber-500",
  info: "bg-emerald-500",
};

export default function DiagnosisCard({ diagnosis }) {
  const dotColor = SEVERITY_DOTS[diagnosis.severity] || "bg-slate/40";

  return (
    <div className="rounded-lg border border-slate/10 bg-white/50 p-4">
      <div className="flex items-start gap-2.5">
        <span className={`w-2 h-2 rounded-full shrink-0 mt-1 ${dotColor}`} />
        <div>
          <p className="text-sm font-medium text-ink">{diagnosis.title}</p>
          {diagnosis.prescription && (
            <p className="text-xs text-slate/60 mt-1">{diagnosis.prescription}</p>
          )}
        </div>
      </div>
    </div>
  );
}
