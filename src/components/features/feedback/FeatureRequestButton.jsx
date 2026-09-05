"use client";

import { useState } from "react";
import { LightBulbIcon } from "@heroicons/react/24/outline";
import FeedbackModal from "./FeedbackModal";
import { useRail } from "@/components/features/platform/AppRail/RailContext";

/**
 * "Request a feature" — the one button in the rail that asks for something back.
 *
 * ⚠️ IT IS NOT A ROW, AND THAT IS THE WHOLE POINT. It shipped as a fourth quiet
 * grey row above Notifications and disappeared into them: four identical rows in a
 * column, three of which you press when something is wrong. A request is the one
 * thing here we actively want more of, so it gets a surface, a border and the
 * accent colour, and it reads as a control rather than a destination.
 *
 * ⚠️ px-2 WHERE A ROW USES px-[9px], AND THE ONE PIXEL IS THE BORDER. This is the
 * only control in the rail with a visible outline, so 8px of padding plus 1px of
 * border is what puts its glyph in the same column as every borderless icon above
 * it. Matching the rows' 9px instead pushes it a pixel right, which at 18px is
 * visible as a wobble down the column.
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
