"use client";

import SetupStatusControl, { statusAction } from "./SetupStatusControl";
import { statusLabel } from "./SetupStatusMarker";

const PARENT = { campaign: "its campaign", adset: "its ad set" };

/**
 * The top of every Setup pane: what the selected campaign, ad set or ad is doing on
 * Meta, and the switch that changes it, on one row.
 *
 * ⚠️ THE NOTICE NAMES THE SELECTED NODE'S STATE, NOT THE CAMPAIGN'S. It used to say
 * "Live on Meta" on every pane, which sat beside a Resume button on a paused ad set
 * and contradicted it. Sage (the product's "live" colour) only when it is delivering;
 * a still dot either way, because a state is a fact, not an event (motion policy).
 *
 * The second line is the frame for every edit below it, said once here rather than
 * on each field. The confirm before a learning-restarting change says it again.
 */
export default function SetupStatusBar({ entityType, entity, onSaved }) {
  const action = statusAction(entity);
  const running = action.kind === "pause";
  const headline = running
    ? "Live on Meta."
    : action.kind === "resume"
      ? "Paused."
      : action.kind === "held"
        ? `Paused by ${PARENT[action.parent]}.`
        : `${statusLabel(entity?.effectiveStatus || entity?.status)}.`;

  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <div
        className={`flex min-w-0 flex-1 items-start gap-2.5 rounded-lg border px-3 py-2 ${
          running ? "border-sage/25 bg-sage/[0.07]" : "border-hairline bg-slate/[0.04]"
        }`}
      >
        <span
          aria-hidden="true"
          className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${running ? "bg-sage-deep" : "bg-slate/50"}`}
        />
        <p className="text-[12px] leading-relaxed text-slate">
          <span className="font-medium text-ink">{headline}</span>{" "}
          Changes apply right away. Editing targeting, placements or bidding restarts learning.
        </p>
      </div>
      <div className="shrink-0">
        <SetupStatusControl entityType={entityType} entityId={entity?.id} entity={entity} onSaved={onSaved} />
      </div>
    </div>
  );
}
