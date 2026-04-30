"use client";

import StatusDot from "./StatusDot";

function formatRelativeDate(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  const days = Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export default function DraftsTable({ drafts, onSelect, onPush }) {
  return (
    <div className="border border-slate/10 rounded-xl overflow-hidden bg-paper">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate/10 text-left text-[11px] uppercase tracking-wide text-slate/70">
            <th className="px-4 py-2 w-40">Status</th>
            <th className="px-4 py-2">Plan</th>
            <th className="px-4 py-2 w-32">Last edited</th>
            <th className="px-4 py-2 w-40 text-right"></th>
          </tr>
        </thead>
        <tbody>
          {drafts.map((d) => (
            <tr
              key={d.id}
              onClick={() => onSelect?.(d.id)}
              className="border-b border-slate/10 last:border-b-0 cursor-pointer hover:bg-slate/5 transition-colors"
            >
              <td className="px-4 py-3"><StatusDot status={d.status} /></td>
              <td className="px-4 py-3">
                <div className="text-ink truncate max-w-md">{d.name || "Untitled plan"}</div>
              </td>
              <td className="px-4 py-3 text-slate text-xs">{formatRelativeDate(d.updated_at || d.created_at)}</td>
              <td className="px-4 py-3 text-right">
                {d.status === "ready" || d.status === "approved" ? (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); onPush?.(d.id); }}
                    className="text-xs font-medium text-plum hover:text-plum/80 transition-colors"
                  >
                    Push to Meta →
                  </button>
                ) : (
                  <span className="text-xs text-slate/60">Continue editing</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
