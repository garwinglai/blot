import {
  ArrowRightIcon,
  ExclamationTriangleIcon,
  UserGroupIcon,
} from "@heroicons/react/24/outline";

// Replica of StrategistRecommendationsCard: diagnosis + ranked fixes + reasoning.
export default function RecommendationVisual() {
  return (
    <div className="w-full max-w-sm bg-paper border border-plum/25 rounded-xl shadow-xl shadow-ink/5">
      <div className="px-4 pt-3 pb-2.5 border-b border-slate/10">
        <p className="text-[13px] font-semibold text-ink">Why your ads aren&apos;t converting</p>
        <p className="text-[12px] text-slate/65 mt-0.5">2 fixes, ranked by impact</p>
      </div>

      <div className="px-4 py-3 space-y-3">
        <Row
          icon={ExclamationTriangleIcon}
          title="Landing page mismatch"
          detail="Your ad promises 40% off. The page shows 20%."
        />
        <Row
          icon={UserGroupIcon}
          title="Audience too broad"
          detail="Narrow to past visitors and lookalikes."
        />
      </div>

      <div className="px-4 py-3 border-t border-slate/10 flex items-center justify-between">
        <span className="text-[11px] text-slate/60">Grounded in your data</span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-plum text-cream text-[12px] font-medium">
          View report <ArrowRightIcon className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  );
}

function Row({ icon: Icon, title, detail }) {
  return (
    <div className="flex items-start gap-3">
      <Icon className="w-4 h-4 text-plum/70 shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="text-[13px] font-medium text-ink">{title}</p>
        <p className="text-[12px] text-slate/70 mt-0.5 leading-snug">{detail}</p>
      </div>
    </div>
  );
}
