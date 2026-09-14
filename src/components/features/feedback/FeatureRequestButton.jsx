"use client";

import { useState } from "react";
import { LightBulbIcon } from "@heroicons/react/24/outline";
import FeedbackModal from "./FeedbackModal";
import { useRail } from "@/components/features/platform/AppRail/RailContext";

/**
 * "Request a feature" — the one button in the rail that asks for something back.
 *
 * Deliberately not a RailRow. A request is the one thing here we want more of, so
 * it gets a surface, a border and the accent colour, and reads as a control.
 *
 * ⚠️ px-2 where a RailRow uses px-[9px]. The extra pixel is the border, and it keeps
 * the glyph aligned with the borderless icons above it.
 *
 * It writes to the `feedback` table with type "feature" — see
 * supabase/migrations/20260905_feedback_feature_requests.sql — and lands in
 * /admin/feedback.
 */
export default function FeatureRequestButton() {
  const { expanded } = useRail();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Request a feature"
        title={expanded ? undefined : "Request a feature"}
        className="flex w-full items-center gap-2.5 rounded-lg border border-plum/40 bg-plum/10 px-2 py-2 text-left text-plum transition-colors hover:bg-plum/20 active:bg-plum/25 dark:border-plum/60 dark:bg-plum/30 dark:text-cream dark:hover:bg-plum/40"
      >
        <span className="grid h-[18px] w-[18px] shrink-0 place-items-center">
          <LightBulbIcon className="h-[18px] w-[18px]" />
        </span>
        <span
          aria-hidden={!expanded}
          className={`min-w-0 flex-1 truncate text-[12px] font-semibold leading-none transition-opacity duration-150 ${
            expanded ? "opacity-100" : "opacity-0"
          }`}
        >
          Request a feature
        </span>
      </button>
      <FeedbackModal isOpen={open} onClose={() => setOpen(false)} type="feature" />
    </>
  );
}
