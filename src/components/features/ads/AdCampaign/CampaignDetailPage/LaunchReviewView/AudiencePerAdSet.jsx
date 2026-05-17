"use client";

import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";

// Per-ad-set row for the Launch Review page. The plan's audience details
// already live on the Plan tab in dense form — here we surface only what
// the user is authorizing: name, role, and a one-line targeting hint.
export default function AudiencePerAdSet({ planData }) {
  const campaigns = getCampaignsFromPlan(planData);
  const rows = [];
  for (const c of campaigns) {
    for (const set of c.ad_sets || []) {
      rows.push({
        key: set.ad_set_id_local || `${c.purpose}_${rows.length}`,
        name: set.name || set.role || "Ad set",
        role: formatRole(set),
        targeting: formatTargeting(set),
      });
    }
  }
  if (rows.length === 0) return null;

  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <div key={row.key} className="flex items-baseline gap-3 text-[13px] leading-relaxed">
          <span className="font-medium text-ink min-w-0 truncate">{row.name}</span>
          {row.role && (
            <span className="text-[11px] text-slate/65 uppercase tracking-wide whitespace-nowrap">
              {row.role}
            </span>
          )}
          <span className="text-slate truncate ml-auto text-right">{row.targeting}</span>
        </div>
      ))}
    </div>
  );
}

function formatRole(set) {
  const r = String(set?.audience_role || set?.audience_type || set?.role || "").toLowerCase();
  if (r === "retention" || r === "warm") return "Retention";
  if (r === "lookalike") return "Lookalike";
  if (r === "cold" || r === "prospecting") return "Prospecting";
  return r ? r.replace(/_/g, " ") : "";
}

function formatTargeting(set) {
  if (set?.audience?.custom_audience_name) return set.audience.custom_audience_name;
  if (set?.audience?.list_name) return set.audience.list_name;
  if (set?.audience?.description) return set.audience.description;
  const r = String(set?.audience_role || set?.audience_type || "").toLowerCase();
  if (r === "cold" || r === "prospecting") return "Advantage+ broad targeting";
  return "Meta default";
}
