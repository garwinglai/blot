"use client";

import BlobbyHeader from "@/components/features/home/WelcomeMessage/BlobbyHeader";
import AdTitleBar from "./AdTitleBar";

/**
 * Right-pane empty state for a box the user hasn't built into yet.
 *
 * After the angles lock in, every box is seeded with its angle but no image
 * or copy. We deliberately do NOT show the editable form for an unstarted box
 * — an empty form reads as "fill this out yourself" when the real path is
 * chat. Instead the body stays a clean Blottie + invitation, and the left nav
 * shows the angles + ads. The form/preview only appears once the user commits
 * a creative (clicks "Use this creative") or Blot writes copy into the box.
 *
 * The title bar still renders on top (when we know which box is focused) so an
 * empty ad can be renamed or removed — same delete affordance as a full ad.
 */
export default function CreativeEmptyPane({ creative = null, planId = null, onDeleteAd = null, readOnly = false }) {
  return (
    <div className="h-full flex flex-col overflow-hidden">
      {creative && (
        <AdTitleBar creative={creative} planId={planId} onDeleteAd={onDeleteAd} readOnly={readOnly} />
      )}
      <div className="flex-1 flex flex-col items-center justify-center px-8 py-12">
        <div className="max-w-xs text-center">
          <BlobbyHeader />
          <p className="text-[13px] text-slate/75 leading-relaxed">
            Complete this ad in chat, or ask Blot to generate it for you.
          </p>
        </div>
      </div>
    </div>
  );
}
