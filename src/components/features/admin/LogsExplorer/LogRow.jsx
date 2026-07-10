"use client";

import { useState } from "react";

// Badge tints mirror the chart colors so a red row and a red bar mean the same.
const LEVEL_BADGE = {
  error: "bg-apricot/15 text-apricot",
  warn: "bg-[#c98a2b]/15 text-[#9a6b1c]",
  info: "bg-slate/15 text-slate",
};

export default function LogRow({ row }) {
  const [open, setOpen] = useState(false);
  const hasContext = row.context && Object.keys(row.context).length > 0;
  const time = new Date(row.created_at).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  return (
    <>
      <tr
        onClick={() => hasContext && setOpen((v) => !v)}
        className={`border-t border-slate/10 ${hasContext ? "cursor-pointer hover:bg-coal/[0.03]" : ""}`}
      >
        <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate/70">{time}</td>
        <td className="px-4 py-2.5">
          <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${LEVEL_BADGE[row.level] || LEVEL_BADGE.info}`}>
            {row.level}
          </span>
        </td>
        <td className="whitespace-nowrap px-4 py-2.5 text-xs text-ink/80">{row.source}</td>
        <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs text-slate">{row.event_type}</td>
        <td className="px-4 py-2.5 text-sm text-ink/90">{row.message}</td>
      </tr>
      {open && hasContext && (
        <tr className="border-t border-slate/10 bg-coal/[0.02]">
          <td colSpan={5} className="px-4 py-3">
            <pre className="overflow-x-auto whitespace-pre-wrap text-xs leading-relaxed text-slate">
              {JSON.stringify(row.context, null, 2)}
            </pre>
          </td>
        </tr>
      )}
    </>
  );
}
