"use client";

import { useEffect, useRef } from "react";
import { motion } from "motion/react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useTrialStatus } from "@/hooks/billing/useTrialStatus";
import RailRow from "../platform/AppRail/RailRow";
import { setTrialDockAnchor, useTrialDocked } from "./trialDock";

/**
 * Where the trial countdown goes to live once you close the floating pill: the
 * last row above the divider that starts the notifications group.
 *
 * ⚠️ THE WRAPPER IS ALWAYS MOUNTED, THE ROW IS NOT. The pill has to know where to
 * fly BEFORE the row exists, so this keeps a zero-height element in the rail's
 * layout from the first paint and grows the row inside it on landing. Rendering
 * nothing until docked would leave the pill measuring an element that is not
 * there yet, and the flight would have nowhere to aim.
 *
 * ⚠️ IT HIDES ON EXPIRY, WHICH IS THE OPPOSITE OF THE PILL. Once the trial is over
 * the pill loses its X and becomes the permanent route to a plan (see
 * TrialCountdownPill), so a rail row too would be a second copy of the same news
 * in a quieter place.
 *
 * Collapsed the row is the number alone — the rail is 48px wide and there is room
 * for exactly one glyph, so the countdown IS the icon. Expanded it says what the
 * number counts.
 */
export default function TrialRailRow() {
  const { onTrial, expired, daysLeft } = useTrialStatus();
  const { openPanel } = useWorkspace();
  const docked = useTrialDocked();
  const ref = useRef(null);

  useEffect(() => {
    setTrialDockAnchor(ref.current);
    return () => setTrialDockAnchor(null);
  }, [onTrial, expired]);

  if (!onTrial || expired || daysLeft == null) return null;

  const urgent = daysLeft <= 2;
  const label = daysLeft === 1 ? "1 day left in trial" : `${daysLeft} days left in trial`;

  return (
    <div ref={ref} className="shrink-0 px-1.5">
      {docked && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
          className="overflow-hidden"
        >
          <div className="pb-1.5">
            <RailRow label={label} onClick={() => openPanel("settings", { tab: "billing" })}>
              <span
                className={`grid h-[18px] w-[18px] place-items-center rounded-full text-[10px] font-semibold leading-none tabular-nums ${
                  urgent ? "bg-plum text-on-plum" : "ring-1 ring-current"
                }`}
              >
                {daysLeft}
              </span>
            </RailRow>
          </div>
        </motion.div>
      )}
    </div>
  );
}
