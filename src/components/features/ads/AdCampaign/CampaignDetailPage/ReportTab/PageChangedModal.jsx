"use client";

import { Modal } from "@/components/ui";
import { formatDate } from "@/lib/utils/dateFormat";

/**
 * Asked before Reanalyze when a recent landing-page read would be reused: has the owner changed
 * their website since? Only they know, and a stored read of a page they rebuilt is stale.
 * Yes reads the pages fresh, No reuses the stored read. Closing it starts nothing.
 */
export default function PageChangedModal({ since, onAnswer, onClose }) {
  const date = formatDate(since);
  return (
    <Modal isOpen={!!since} onClose={onClose} title="Changed your website?" showCloseButton>
      <p className="text-[13px] leading-relaxed text-slate">
        Blot last read your landing page on {date}. If you have changed it since, Blot will read it again.
      </p>
      <div className="mt-5 flex justify-end gap-2">
        <button
          type="button"
          onClick={() => onAnswer(false)}
          className="rounded-lg px-4 py-2 text-[12px] font-medium text-slate transition-colors hover:text-ink"
        >
          No, it&apos;s the same
        </button>
        <button
          type="button"
          onClick={() => onAnswer(true)}
          className="rounded-lg bg-coal px-4 py-2 text-[12px] font-medium text-cream transition-colors hover:bg-paper hover:text-ink"
        >
          Yes, read it again
        </button>
      </div>
    </Modal>
  );
}
