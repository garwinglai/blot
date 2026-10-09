"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { formatDateTime } from "@/lib/utils/dateFormat";

/**
 * Today's morning check, one line above the moves, with the earlier ones since this read folded.
 *
 * The daily agent checks every morning and only writes a full read when something changed, so
 * on a quiet day the read below can be several days old. Without this line the owner opened the
 * report and saw only that old read, with nothing saying Blot had looked again today.
 * `checks` are the quiet checks since the latest full read, newest first.
 */
export default function MorningCheckNote({ checks = [] }) {
  const [open, setOpen] = useState(false);
  if (!checks.length) return null;
  const [latest, ...earlier] = checks;

  return (
    <div className="mt-4 max-w-[60ch] border-l-2 border-slate/15 pl-3">
      <p className="text-[12px] text-slate">Morning check, {formatDateTime(latest.checked_at)}</p>
      <p className="mt-0.5 text-[14.5px] leading-relaxed text-ink">{latest.note}</p>
      {earlier.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mt-2 flex items-center gap-1.5 text-[12px] text-slate transition-colors hover:text-ink"
        >
          <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          {earlier.length} earlier {earlier.length === 1 ? "check" : "checks"} since this analysis
        </button>
      )}
      {open && (
        <ul className="mt-2 space-y-2.5">
          {earlier.map((c) => (
            <li key={c.id}>
              <p className="text-[12px] text-slate">{formatDateTime(c.checked_at)}</p>
              <p className="text-[13.5px] leading-relaxed text-ink/85">{c.note}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
