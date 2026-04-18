"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { getAudienceTypeDisplay } from "@/lib/utils/businessLanguage";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";

export default function AdvancedDetails({ plan, data }) {
  const [open, setOpen] = useState(false);
  const pd = data || plan?.plan_data || {};
  const audience = pd.audience || {};
  const adSets = pd.ad_sets || [];
  const campaigns = getCampaignsFromPlan(pd);
  const isMultiCampaign = campaigns.length > 1;
  const schedule = pd.schedule;
  const kpis = pd.success_metrics?.kpis || [];
  const refreshCadence = pd.refresh_cadence;
  const scalingNotes = pd.scaling_notes;
  const geo = audience.geo;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 w-full text-left py-2 group"
      >
        <ChevronRightIcon
          className={`w-4 h-4 text-slate transition-transform duration-200 ${open ? "rotate-90" : ""}`}
        />
        <span className="text-sm uppercase tracking-wider text-slate/60 group-hover:text-slate transition-colors">
          Advanced Details
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="space-y-4 pt-2 pb-1 text-sm">
              {/* Ad Set Structure */}
              {adSets.length > 0 && (
                <DetailBlock label="Ad Sets">
                  {isMultiCampaign ? (
                    campaigns.map((c, ci) => (
                      <div key={ci} className={ci > 0 ? "mt-3" : ""}>
                        <p className="text-[11px] font-medium text-slate/70 uppercase tracking-wide mb-1">
                          {c.purpose === "test" ? "Testing Campaign" : "Scaling Campaign"} ({c.budget_pct}%)
                        </p>
                        <div className="space-y-2">
                          {(c.ad_sets || []).map((as, i) => (
                            <AdSetRow key={i} adSet={as} />
                          ))}
                        </div>
                      </div>
                    ))
                  ) : (
                    <>
                      <p className="text-[13px] text-ink/70 mb-2">{buildAdSetExplanation(adSets)}</p>
                      <div className="space-y-2">
                        {adSets.map((as, i) => (
                          <AdSetRow key={i} adSet={as} />
                        ))}
                      </div>
                    </>
                  )}
                  {audience.exclude_existing_customers && (
                    <p className="text-[11px] text-ink/50 mt-2">Existing customers excluded from cold and lookalike audiences</p>
                  )}
                </DetailBlock>
              )}

              {/* Target Audience */}
              <DetailBlock label="Target Audience">
                <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-sky/10 text-sky mr-2">
                  {getAudienceTypeDisplay(audience.type)}
                </span>
                {audience.description && <p className="text-ink/80 mt-1">{audience.description}</p>}
              </DetailBlock>

              {/* Geo Targeting */}
              {geo && (
                <DetailBlock label="Location">
                  <p className="text-ink/80">
                    {geo.states?.length ? `${geo.states.join(", ")} (${geo.country || "US"})` : geo.country || "US"}
                  </p>
                </DetailBlock>
              )}

              {schedule?.duration_days && (
                <DetailBlock label="Flight Schedule">
                  <p className="text-ink/80">{schedule.duration_days} days{schedule.start_date ? ` starting ${schedule.start_date}` : ""}</p>
                </DetailBlock>
              )}

              {kpis.length > 0 && (
                <DetailBlock label="Reporting">
                  <div className="flex flex-wrap gap-1.5">
                    {kpis.map((k) => (
                      <span key={k} className="text-[11px] px-2 py-0.5 rounded-full bg-slate/8 text-ink/70">{k}</span>
                    ))}
                  </div>
                </DetailBlock>
              )}

              {(refreshCadence || scalingNotes) && (
                <DetailBlock label="Scaling">
                  <p className="text-ink/80">
                    {refreshCadence && <>Creative refresh: {refreshCadence}</>}
                    {scalingNotes && <>{refreshCadence ? " · " : ""}{scalingNotes}</>}
                  </p>
                </DetailBlock>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const AUDIENCE_TYPE_STYLES = {
  cold: "bg-sky/10 text-sky",
  lookalike: "bg-violet-500/10 text-violet-600",
  retargeting: "bg-amber-500/10 text-amber-600",
};

function AdSetRow({ adSet }) {
  const type = adSet.audience_type || "cold";
  const style = AUDIENCE_TYPE_STYLES[type] || AUDIENCE_TYPE_STYLES.cold;
  const budgetDisplay = adSet.budget_cents
    ? `$${(adSet.budget_cents / 100).toFixed(0)}/day`
    : `${adSet.budget_split_pct}%`;

  return (
    <div className="flex items-center justify-between py-1.5 px-2 rounded-md bg-slate/5">
      <div className="flex items-center gap-2">
        <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full ${style}`}>
          {type}
        </span>
        <span className="text-[12px] text-ink/70">{adSet.targeting_notes || adSet.name}</span>
      </div>
      <span className="text-[12px] font-medium text-ink/60">{budgetDisplay}</span>
    </div>
  );
}

function buildAdSetExplanation(adSets) {
  if (adSets.length === 1) {
    return "Your campaign runs as 1 ad set. Meta will show your ads to new people most likely to convert.";
  }
  const types = adSets.map((as) => as.audience_type || "cold");
  const parts = [];
  if (types.includes("cold")) {
    const cold = adSets.find((as) => as.audience_type === "cold");
    parts.push(`finding new customers (${cold?.budget_split_pct || 75}%)`);
  }
  if (types.includes("lookalike")) {
    const look = adSets.find((as) => as.audience_type === "lookalike");
    parts.push(`reaching people like your customers (${look?.budget_split_pct || 25}%)`);
  }
  if (types.includes("retargeting")) {
    const ret = adSets.find((as) => as.audience_type === "retargeting");
    parts.push(`re-engaging site visitors (${ret?.budget_split_pct || 20}%)`);
  }
  return `Your campaign runs as ${adSets.length} ad sets: ${parts.join(", ")}.`;
}

function DetailBlock({ label, children }) {
  return (
    <div>
      <p className="text-sm font-medium text-slate uppercase tracking-wide mb-1.5">{label}</p>
      {children}
    </div>
  );
}
