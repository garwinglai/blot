"use client";

const STATUS_STYLES = {
  draft: "bg-slate/10 text-slate",
  approved: "bg-emerald/10 text-emerald",
  pushed: "bg-plum/10 text-plum",
};

export default function BriefSummary({ plan, data, logoUrl }) {
  const pd = data || plan?.plan_data || {};
  const status = plan?.status || "draft";
  const name = pd.campaign_name || "Campaign Plan";

  return (
    <div>
      <div className="flex items-center gap-2.5 mb-3">
        {logoUrl && (
          <img src={logoUrl} alt="Brand logo" className="w-8 h-8 rounded-lg object-contain shrink-0" />
        )}
        <h2 className="text-2xl font-semibold text-ink">{name}</h2>
        <span
          className={`text-[11px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-full shrink-0 ${
            STATUS_STYLES[status] || STATUS_STYLES.draft
          }`}
        >
          {status}
        </span>
      </div>
    </div>
  );
}
