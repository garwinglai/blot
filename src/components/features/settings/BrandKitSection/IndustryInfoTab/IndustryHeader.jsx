"use client";

export default function IndustryHeader({ industryLabel, isPersonalized }) {
  return (
    <div className="mb-5">
      <h3 className="text-lg font-medium text-ink">{industryLabel}</h3>
      <p className="text-sm text-slate/80 mt-1 leading-relaxed">
        Estimate what your ads could deliver before you launch. Set a daily budget, pick an objective, and Blot projects results from real {industryLabel} benchmarks.
      </p>
      {!isPersonalized && (
        <p className="text-xs text-slate/60 mt-2">
          Add your AOV and margin below for personalized profit projections.
        </p>
      )}
    </div>
  );
}
