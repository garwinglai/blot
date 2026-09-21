"use client";

import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import { useAiLabelCount } from "@/hooks/launch/useAiLabelCount";
import PlanContextRow from "../PlanBriefView/v5/PlanContext/PlanContextRow";
import AdvisoryRow, { advisoryLabel } from "./AdvisoryRow";
import AiLabelRow from "./AiLabelRow";

// Everything that isn't a launch gate, in the order the owner needs it:
//   "Before it runs" — the AI-media declaration (Meta's, not optional) and the
//                      true-but-not-blocking findings. One line each, detail on tap.
//   "Blot also checked" — the receipts. A check that passes leaves no other trace
//                      in the product, so without this the owner can't tell it ran.
//
// Kept out of the launch gates: those rows are the gaps that STOP the push, each
// with its own fix-it control. Mixing a warning in would either read as a blocker
// or teach the owner that unchecked rows are optional.
//
// Shares the SWR key with PreLaunchGates, so mounting both costs one request.

const CARD = "@container overflow-hidden rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper px-4";

export default function LaunchAdvisories({ planId, planVersion = null }) {
  const { advisories, verified } = useLaunchChecks(planId, planVersion);
  const { count, total } = useAiLabelCount(planId);

  const hasBefore = count > 0 || advisories.length > 0;
  if (!hasBefore && !verified.length) return null;

  return (
    <>
      {hasBefore && (
        <section>
          <h3 className="text-[15px] font-semibold text-ink">Before it runs</h3>
          <p className="mb-3 mt-0.5 text-[12px] text-slate">
            None of this stops the launch. Open a row for what to do.
          </p>
          <div className={CARD}>
            <AiLabelRow count={count} total={total} />
            {advisories.map((a) => (
              <AdvisoryRow key={a.id} advisory={a} />
            ))}
          </div>
        </section>
      )}

      {verified.length > 0 && (
        <section>
          <h3 className="mb-3 text-[15px] font-semibold text-ink">Blot also checked</h3>
          <div className={CARD}>
            {verified.map((v) => (
              <PlanContextRow
                key={v.id}
                label={advisoryLabel(v.id)}
                complete
                aside={v.url ? <a href={v.url} target="_blank" rel="noopener noreferrer" className="break-all text-plum hover:text-plum/80">{v.url}</a> : null}
              >
                {v.detail || v.title}
              </PlanContextRow>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
