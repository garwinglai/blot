"use client";

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from "recharts";

// Level colors, shared with the table badges. Red for error, gold for warn,
// muted slate for info — the eye lands on red first, which is the point.
const COLORS = { error: "#c2554d", warn: "#c98a2b", info: "#9aa0a6" };

export default function LogChart({ series }) {
  const empty = series.every((d) => d.total === 0);

  return (
    <div className="rounded-2xl border border-slate/20 bg-paper/70 p-4">
      <div className="h-64">
        {empty ? (
          <div className="flex h-full items-center justify-center text-sm text-slate/60">
            No log activity in this window
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.06)" />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" tickLine={false} axisLine={false} />
              <YAxis allowDecimals={false} width={32} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <Tooltip cursor={{ fill: "rgba(0,0,0,0.03)" }} contentStyle={{ borderRadius: 12, border: "1px solid rgba(0,0,0,0.1)", fontSize: 12 }} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="error" stackId="a" fill={COLORS.error} name="Error" />
              <Bar dataKey="warn" stackId="a" fill={COLORS.warn} name="Warn" />
              <Bar dataKey="info" stackId="a" fill={COLORS.info} name="Info" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
