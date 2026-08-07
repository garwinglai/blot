"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/Modal";

/**
 * Shown when Reanalyze is clicked inside the cooldown window. It is not an error, so it
 * explains rather than warns: Meta has not reported anything new yet, so a second read
 * would say the same thing. The countdown ticks live and the copy names the way out
 * (act on a move and the wait lifts), so this never feels like a locked door.
 */
export default function ReanalyzeCooldownModal({ open, secondsLeft = 0, onClose }) {
  const [remaining, setRemaining] = useState(secondsLeft);

  // Re-seed whenever the modal opens with a fresh figure from the server.
  useEffect(() => {
    if (open) setRemaining(secondsLeft);
  }, [open, secondsLeft]);

  useEffect(() => {
    if (!open || remaining <= 0) return;
    const t = setInterval(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [open, remaining]);

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const ready = remaining <= 0;

  return (
    <Modal isOpen={open} onClose={onClose} title="Just analyzed" showCloseButton>
      <div className="space-y-4 text-[13px] text-slate">
        <p>
          Meta reports results on a delay, so a new read right now would be the same numbers
          and the same answer. The analysis on screen is current.
        </p>

        <div className="rounded-lg bg-paper px-4 py-3 text-center">
          {ready ? (
            <p className="text-[14px] font-medium text-ink">You can reanalyze now</p>
          ) : (
            <>
              <p className="text-[24px] font-medium text-ink tabular-nums leading-none">
                {mins}:{String(secs).padStart(2, "0")}
              </p>
              <p className="mt-1.5 text-[12px] text-slate">until the next analysis</p>
            </>
          )}
        </div>

        <p>
          Approve one of the recommended moves and you can reanalyze straight away, because
          the campaign has actually changed at that point.
        </p>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-coal px-4 py-2 text-[12px] font-medium text-cream transition-colors hover:bg-paper hover:text-ink"
          >
            {ready ? "Close" : "Got it"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
