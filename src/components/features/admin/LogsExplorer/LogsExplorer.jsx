"use client";

import { useMemo, useState } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import LogChart from "./LogChart";
import LogTable from "./LogTable";
import { buildDailySeries } from "./logBuckets";

const WINDOWS = [7, 30, 90];
const LEVELS = ["all", "error", "warn", "info"];

export default function LogsExplorer({ rows, days, sources }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [level, setLevel] = useState("all");
  const [source, setSource] = useState("all");

  const setDays = (d) => {
    const p = new URLSearchParams(params);
    p.set("days", String(d));
    router.push(`${pathname}?${p.toString()}`);
  };

  // Source filter drives both the chart and the table; level filters the table
  // only (the chart IS the level breakdown). Both are in-memory — instant.
  const bySource = useMemo(() => (source === "all" ? rows : rows.filter((r) => r.source === source)), [rows, source]);
  const series = useMemo(() => buildDailySeries(bySource, days), [bySource, days]);
  const tableRows = useMemo(() => (level === "all" ? bySource : bySource.filter((r) => r.level === level)), [bySource, level]);

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-5">
        <h1 className="text-xl font-semibold text-ink">Logs</h1>
        <p className="mt-1 text-sm text-slate">
          Warnings, errors, and ops alerts the app records. Click a row to see its context.
        </p>
      </header>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-slate/20 p-0.5">
          {WINDOWS.map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-md px-2.5 py-1 text-xs transition-colors ${
                days === d ? "bg-coal/10 text-ink" : "text-slate hover:text-ink"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          className="rounded-lg border border-slate/20 bg-paper px-2.5 py-1 text-xs text-ink"
        >
          {LEVELS.map((l) => (
            <option key={l} value={l}>{l === "all" ? "All levels" : l}</option>
          ))}
        </select>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-lg border border-slate/20 bg-paper px-2.5 py-1 text-xs text-ink"
        >
          <option value="all">All sources</option>
          {sources.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      <LogChart series={series} />
      <LogTable rows={tableRows} />
    </div>
  );
}
