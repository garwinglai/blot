"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { Button, IconButton } from "@/components/ui";
import { BUILD_ESTIMATE } from "@/lib/ads/campaignFlow/buildEstimate";

/**
 * The gap between asking for a campaign and a draft existing.
 *
 * Blot writes nothing until it has a plan worth saving, which is right — but it
 * means the Drafts tab has nothing to show for a conversation that may run
 * several minutes. Without this the owner asks for a campaign, watches the panel
 * not change, and reasonably concludes nothing happened.
 *
 * TWO STAGES, because the honest sentence differs. Coming from "+ Campaign" the
 * chat is about to ask its questions, so the owner is needed there. Coming from
 * the build turn nothing is being asked: Blot is writing, and the only true
 * thing to say is that the draft appears here when it is done.
 *
 * It is a placeholder, not a progress bar: it claims no percentage, because nothing here
 * knows one. What it does give is HOW LONG, on the building stage where that is knowable —
 * a spinner with no horizon is the thing people close the tab on. The estimate comes from
 * the same constant the chat's status line uses, so the two can't promise different waits.
 * The chat's own checklist carries what is actually happening.
 *
 * Both exits stop the turn Blot is in. The button then opens the manual
 * builder, and the ✕ just stops. ⚠️ The ✕ is not "hide this": Blot planning on
 * after the row is closed spends credits on a campaign nobody is waiting for.
 */
export default function BlotBuildingRow({ productName, stage = "questions", onStop, onBuildMyself, busy = false, error = null }) {
  const building = stage === "building";
  return (
    <div className="mb-3 flex items-start gap-3 rounded-xl border border-plum/25 bg-plum/5 px-4 py-3">
      <span
        className="mt-0.5 w-4 h-4 shrink-0 rounded-full border-2 border-plum/30 border-t-plum animate-spin"
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 flex-wrap">
          <p className="text-[13px] font-medium text-ink">
            {building
              ? `Building your campaign${productName ? ` for ${productName}` : ""}`
              : productName ? `Planning a campaign for ${productName}` : "Planning your campaign"}
          </p>
          {building && <span className="text-[12px] text-slate tabular-nums">{BUILD_ESTIMATE}</span>}
        </div>
        <p className="text-[12px] text-slate leading-relaxed mt-0.5">
          {building
            ? "Blot is working out the strategy and writing the ads. The draft appears here when it's done. Nothing is on Meta and nothing is spending."
            : "Finish it in the chat. Blot has a few questions, and the draft appears here as soon as it has one."}
        </p>
        {onBuildMyself && (
          <Button variant="plum-soft" size="xs" onClick={onBuildMyself} disabled={busy} className="mt-2">
            {busy ? "Opening the builder..." : "Stop Blot and build myself"}
          </Button>
        )}
        {error && <p className="mt-1.5 text-[12px] text-apricot-deep">{error}</p>}
      </div>
      <IconButton
        icon={XMarkIcon}
        label="Stop Blot building this campaign"
        onClick={onStop}
        className="-mr-1.5 -mt-1.5"
      />
    </div>
  );
}
