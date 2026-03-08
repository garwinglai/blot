"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { getAudienceTypeDisplay } from "@/lib/utils/businessLanguage";

export default function AdvancedDetails({ plan, data }) {
  const [open, setOpen] = useState(false);
  const pd = data || plan?.plan_data || {};
  const audience = pd.audience || {};
  const schedule = pd.schedule;
  const kpis = pd.success_metrics?.kpis || [];
  const framework = pd.decision_framework || [];
  const refreshCadence = pd.refresh_cadence;
  const scalingNotes = pd.scaling_notes;
  const insight = pd.trust_builders?.business_specific_insight;
  const continuation = pd.trust_builders?.continuation_plan;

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
              <DetailBlock label="Target Audience">
                <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-sky/10 text-sky mr-2">
                  {getAudienceTypeDisplay(audience.type)}
                </span>
                {audience.description && <p className="text-ink/80 mt-1">{audience.description}</p>}
              </DetailBlock>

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

              {framework.length > 0 && (
                <DetailBlock label="Decision Rules">
                  <div className="space-y-1">
                    {framework.map((rule, i) => (
                      <p key={i} className="text-ink/70 border-l-2 border-slate/15 pl-3">
                        <span className="font-medium text-ink/80">{rule.signal}</span> — {rule.threshold} → {rule.action}
                      </p>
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

              {(insight || continuation) && (
                <DetailBlock label="Additional Insights">
                  {insight && <p className="text-ink/80">{insight}</p>}
                  {continuation && <p className="text-ink/80 mt-1">{continuation}</p>}
                </DetailBlock>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function DetailBlock({ label, children }) {
  return (
    <div>
      <p className="text-sm font-medium text-slate uppercase tracking-wide mb-1.5">{label}</p>
      {children}
    </div>
  );
}
