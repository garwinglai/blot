"use client";

const SAC_LABELS = {
  HOUSING: "housing",
  EMPLOYMENT: "employment",
  CREDIT: "credit",
  ISSUES_ELECTIONS_POLITICS: "social issues, elections, or politics",
};

export default function ConstraintBanner({ vm }) {
  if (!vm?.isSpecialAdCategory) return null;
  const cat = vm.specialAdCategories?.[0];
  const label = SAC_LABELS[cat] || cat?.toLowerCase() || "this category";

  return (
    <div className="rounded-xl border border-apricot/30 bg-apricot/8 px-4 py-3 flex items-start gap-3">
      <div className="w-1.5 h-1.5 rounded-full bg-apricot mt-2 shrink-0" />
      <div className="flex-1">
        <p className="text-[13px] font-medium text-ink">
          Special category: {label}
        </p>
        <p className="text-[12px] text-ink/65 leading-relaxed mt-0.5">
          Meta restricts targeting for this category. Lookalike audiences are off, age stays 18+, and Meta&apos;s audience expansion is forced on. Your reach will be wider and less precise. That&apos;s a Meta requirement, not Blot&apos;s choice.
        </p>
      </div>
    </div>
  );
}
