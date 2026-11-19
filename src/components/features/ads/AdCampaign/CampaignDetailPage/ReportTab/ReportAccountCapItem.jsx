"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { sendToBlot } from "./reportMoveParts";
import MoveCardFrame, { PrimaryButton } from "./MoveCardFrame";

/**
 * Account spending-limit card — the account-wide cap that throttles EVERY campaign when hit,
 * not just this one. Same card as every move, marked by its apricot warning icon. A clickable action,
 * not a static warning: tapping it opens chat seeded for the move, where Blot surfaces the blast
 * radius (which other campaigns resume) and raises/removes the cap on explicit consent. Same
 * blot:auto-send handoff as the action cards' "Next".
 */
export default function ReportAccountCapItem({ finding, campaignId }) {
  function handleSetUp() {
    const text = `Let's work on this: raise my ad account's spending limit. ${finding.description || "The account hit its spending limit, so Meta stopped delivery across every campaign."} Walk me through it and the impact on my other campaigns before changing anything.`;
    sendToBlot({ text, campaignId });
  }

  return (
    <MoveCardFrame
      mark={<ExclamationTriangleIcon className="h-4 w-4 text-apricot-deep" aria-hidden="true" />}
      title={finding.title}
      actions={<PrimaryButton onClick={handleSetUp} arrow>Raise the limit</PrimaryButton>}
    >
      {finding.description && <p>{finding.description}</p>}
    </MoveCardFrame>
  );
}
