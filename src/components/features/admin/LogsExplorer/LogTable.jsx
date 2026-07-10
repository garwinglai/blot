"use client";

import LogRow from "./LogRow";

const MAX_ROWS = 200;

export default function LogTable({ rows }) {
  if (rows.length === 0) {
    return (
      <div className="mt-6 rounded-2xl border border-slate/20 bg-paper/70 p-8 text-center text-sm text-slate/60">
        No log entries match these filters
      </div>
    );
  }

  const shown = rows.slice(0, MAX_ROWS);

  return (
    <div className="mt-6 overflow-hidden rounded-2xl border border-slate/20 bg-paper/70">
      <table className="w-full text-left">
        <thead className="bg-coal/5 text-xs uppercase tracking-wide text-slate/60">
          <tr>
            <th className="px-4 py-2 font-medium">Time</th>
            <th className="px-4 py-2 font-medium">Level</th>
            <th className="px-4 py-2 font-medium">Source</th>
            <th className="px-4 py-2 font-medium">Event</th>
            <th className="px-4 py-2 font-medium">Message</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <LogRow key={r.id} row={r} />
          ))}
        </tbody>
      </table>
      {rows.length > MAX_ROWS && (
        <p className="border-t border-slate/10 px-4 py-2 text-xs text-slate/50">
          Showing the {MAX_ROWS} most recent of {rows.length}. Narrow the window or filters to see more.
        </p>
      )}
    </div>
  );
}
