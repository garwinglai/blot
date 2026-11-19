"use client";

import { LinkIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import MoveCardFrame, { PrimaryButton } from "./MoveCardFrame";

/**
 * A platform move — something the owner fixes on Blot (e.g. link a product), not on Meta.
 * Lives in the moves sidebar as a compact action card: the title + an in-app CTA button.
 *
 * A critical one (the pixel is not recording the campaign's conversion) sits in the same
 * card, marked only by its icon and colour: it invalidates every conversion number in the
 * report, so it must not read as one more housekeeping nudge.
 */
export default function ReportPlatformItem({ finding, onAction }) {
  const cta = finding.signal_data?.platform_cta || {};
  const critical = finding.severity === "critical";
  const Icon = critical ? ExclamationTriangleIcon : LinkIcon;
  return (
    <MoveCardFrame
      mark={<Icon className={`h-4 w-4 ${critical ? "text-apricot-deep" : "text-slate"}`} aria-hidden="true" />}
      title={finding.title}
      actions={<PrimaryButton onClick={() => onAction?.(cta)} arrow>{cta.label || "Open"}</PrimaryButton>}
    >
      {finding.description && <p>{finding.description}</p>}
    </MoveCardFrame>
  );
}
