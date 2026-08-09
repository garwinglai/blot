"use client";

import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";

// Filter row pinned above the scrollable campaign list. Only rendered when the
// list is long enough that scanning it by eye stops working.
export default function CampaignSearchField({ value, onChange, shown, total }) {
  return (
    <div className="flex items-center gap-2 px-4 py-2.5">
      <MagnifyingGlassIcon className="w-4 h-4 shrink-0 text-slate/60" aria-hidden />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder="Search campaigns"
        aria-label="Search campaigns"
        className="min-w-0 flex-1 bg-transparent text-[14px] leading-snug text-ink placeholder:text-slate/60 focus:outline-none"
      />
      <span className="shrink-0 text-[12px] text-slate/70 tabular-nums">
        {shown} of {total}
      </span>
    </div>
  );
}
