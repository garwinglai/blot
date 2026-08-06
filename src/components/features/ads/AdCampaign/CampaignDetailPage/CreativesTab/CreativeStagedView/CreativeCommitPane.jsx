"use client";

import { useMemo } from "react";
import BlobbyHeader from "@/components/features/home/WelcomeMessage/BlobbyHeader";
import PipelineProgress from "@/components/features/chat/ChatMessage/ThinkingIndicator/PipelineProgress";
import useStepTimings from "@/components/features/chat/ChatMessage/ThinkingIndicator/useStepTimings";

/**
 * Shown on the Ads page while a creative the user picked in chat is being
 * committed into this box ("Use creative for Ad N").
 *
 * The click happens in the chat column, so this pane is the only thing telling
 * the user the plan side is working. Without it the ad sat unchanged with no
 * spinner and no timer while the request ran — long enough that it read as
 * hung, since that call downloads the preview into storage (and, with
 * CREATIVE_MULTI_RATIO_ENABLED, regenerates two more aspect ratios first).
 *
 * Deliberately ONE row, not a checklist. The commit is a single request, so the
 * client can't observe a second phase — splitting it into invented steps that
 * tick over on a guess would be a progress bar that lies. The row and its live
 * seconds counter are the honest signal: it's working, and here's how long.
 * Reuses the chat's PipelineProgress so a wait looks the same everywhere.
 */
export default function CreativeCommitPane({ adIndex = null, startedAt = null }) {
  const adLabel = Number.isInteger(adIndex) ? `Ad ${adIndex + 1}` : "this ad";

  const steps = useMemo(
    () => [
      {
        label: `Adding this creative to ${adLabel}`,
        // The timer keys off runId so a second commit in the same session
        // restarts the clock instead of counting from the first one's zero.
        runId: `commit-${adIndex ?? "x"}-${startedAt ?? 0}`,
        status: "active",
      },
    ],
    [adLabel, adIndex, startedAt],
  );
  const timings = useStepTimings(steps);

  return (
    <div className="h-full flex flex-col items-center justify-center px-8 py-12">
      <div className="w-full max-w-xs text-center">
        <BlobbyHeader blottieStatic />
        <p className="text-[13px] text-slate/75 leading-relaxed">
          Saving the image and writing the copy into {adLabel}.
        </p>
        <div className="mt-1 text-left">
          <PipelineProgress pipelineSteps={steps} timings={timings} />
        </div>
      </div>
    </div>
  );
}
