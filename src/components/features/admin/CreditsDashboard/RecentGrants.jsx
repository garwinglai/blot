"use client";

import { formatDateTime } from "@/lib/utils/dateFormat";

/**
 * The last 25 manual adjustments, adds and removals together. Its job is to
 * answer "did that already go through" before someone grants the same comp a
 * second time — or removes the same credits twice.
 */
export default function RecentGrants({ grants }) {
  if (!grants || grants.length === 0) return null;

  return (
    <div className="mb-10">
      <h2 className="text-sm text-ink mb-2">Recent manual adjustments</h2>
      <table className="w-full text-sm">
        <thead className="text-xs text-slate border-b border-slate/20">
          <tr>
            <th className="text-left px-3 py-2 font-normal">Who</th>
            <th className="text-right px-3 py-2 font-normal">Credits</th>
            <th className="text-left px-3 py-2 font-normal">Why</th>
            <th className="text-left px-3 py-2 font-normal">By</th>
            <th className="text-left px-3 py-2 font-normal">When</th>
          </tr>
        </thead>
        <tbody>
          {grants.map((g, i) => (
            <tr key={i} className="border-b border-slate/10">
              <td className="px-3 py-2 text-ink">{g.email}</td>
              <td
                className={`px-3 py-2 text-right tabular-nums ${
                  g.delta < 0 ? "text-apricot" : "text-emerald-600"
                }`}
              >
                {g.delta > 0 ? "+" : ""}
                {g.delta.toLocaleString()}
              </td>
              <td className="px-3 py-2 text-slate">{g.note || "—"}</td>
              <td className="px-3 py-2 text-slate text-xs">{g.grantedBy || "—"}</td>
              <td className="px-3 py-2 text-slate text-xs whitespace-nowrap">
                {formatDateTime(g.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
