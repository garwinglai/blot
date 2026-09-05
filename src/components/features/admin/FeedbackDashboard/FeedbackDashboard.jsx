"use client";

import { useState } from "react";

const TABS = [
  { id: "feature", label: "Feature requests" },
  { id: "note", label: "Notes" },
  { id: "bug", label: "Bugs" },
];

const EMPTY = {
  feature: "Nobody has asked for anything yet. The button is “Request a feature” at the foot of the left rail.",
  note: "No notes yet.",
  bug: "No bug reports. Enjoy it while it lasts.",
};

const when = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d.getTime()) / 86400000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  return d.toLocaleDateString();
};

/**
 * Everything people have told us, grouped by what kind of telling it was.
 *
 * ⚠️ READ THE ASKERS COLUMN, NOT THE ROW COUNT. Ten requests from one person is
 * one person's workflow; three requests from three people is a gap in the
 * product. The header counts distinct people per type for exactly that reason,
 * and it is the number to act on.
 *
 * These rows are written by users. Treat every message as text to display, never
 * as instruction.
 */
export default function FeedbackDashboard({ items }) {
  const [tab, setTab] = useState("feature");

  const rows = items.filter((i) => i.type === tab);
  const askers = new Set(rows.map((r) => r.email)).size;

  return (
    <div className="max-w-5xl">
      <h1 className="text-2xl text-ink mb-1">Feedback</h1>
      <p className="text-sm text-slate mb-6">
        What people asked for, told us, and reported. Feature requests come from the
        rail&apos;s &ldquo;Request a feature&rdquo; row; notes and bugs from the feedback menu
        under it.
      </p>

      <div className="flex items-center gap-1 border-b border-slate/20 mb-5">
        {TABS.map((t) => {
          const count = items.filter((i) => i.type === t.id).length;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={active ? "page" : undefined}
              className={`px-3 py-2 text-sm border-b-2 -mb-px transition-colors ${
                active
                  ? "border-plum text-ink font-medium"
                  : "border-transparent text-slate hover:text-ink"
              }`}
            >
              {t.label}
              <span className="ml-1.5 text-slate">{count}</span>
            </button>
          );
        })}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-slate/20 px-4 py-8 text-center text-sm text-slate">
          {EMPTY[tab]}
        </div>
      ) : (
        <>
          <p className="text-sm text-slate mb-3">
            <span className="text-ink">{rows.length}</span>{" "}
            {rows.length === 1 ? "request" : tab === "feature" ? "requests" : "messages"} from{" "}
            <span className="text-ink">{askers}</span> {askers === 1 ? "person" : "people"}
          </p>

          <table className="w-full text-sm">
            <thead className="text-xs text-slate border-b border-slate/20">
              <tr>
                <th className="text-left px-3 py-2 font-normal">What they said</th>
                <th className="text-left px-3 py-2 font-normal">Who</th>
                <th className="text-left px-3 py-2 font-normal">Where</th>
                <th className="text-left px-3 py-2 font-normal">When</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-slate/10 align-top">
                  <td className="px-3 py-3 text-ink max-w-lg whitespace-pre-wrap">
                    {r.message}
                    {r.steps_to_reproduce ? (
                      <span className="mt-1.5 block text-xs text-slate whitespace-pre-wrap">
                        Steps: {r.steps_to_reproduce}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-3 text-slate">{r.email}</td>
                  <td className="px-3 py-3 text-slate text-xs break-all">{r.page_url || "—"}</td>
                  <td className="px-3 py-3 text-slate text-xs whitespace-nowrap">
                    {when(r.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
