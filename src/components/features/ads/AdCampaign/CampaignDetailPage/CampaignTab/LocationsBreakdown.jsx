"use client";

import { useMetaCountryBreakdown } from "@/hooks";
import { formatNumber, extractResultsFromInsightRow } from "../shared";

export default function LocationsBreakdown({ campaignId, datePreset }) {
  const { insights, isLoading, error } = useMetaCountryBreakdown(campaignId, datePreset);

  if (isLoading) {
    return (
      <section>
        <h2 className="text-lg font-medium text-ink mb-4">Locations</h2>
        <div className="rounded-xl border border-slate/10 bg-slate/5 p-8 text-center text-sm text-slate">
          Loading locations...
        </div>
      </section>
    );
  }
  if (error || !insights?.length) {
    return (
      <section>
        <h2 className="text-lg font-medium text-ink mb-4">Locations</h2>
        <div className="rounded-xl border border-slate/10 bg-slate/5 p-6 text-center text-sm text-slate">
          {error || "No location breakdown available."}
        </div>
      </section>
    );
  }

  const sorted = [...insights].sort((a, b) => (b.impressions || 0) - (a.impressions || 0));

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Locations</h2>
      <p className="text-sm text-slate mb-4">
        Impressions, clicks, and results by country.
      </p>
      <div className="rounded-xl border border-slate/10 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate/10 bg-slate/5">
              <th className="p-3 text-left text-xs font-medium text-slate">Country</th>
              <th className="p-3 text-right text-xs font-medium text-slate">Impressions</th>
              <th className="p-3 text-right text-xs font-medium text-slate">Clicks</th>
              <th className="p-3 text-right text-xs font-medium text-slate">Results</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((row, idx) => (
              <tr key={row.country || idx} className="border-b border-slate/5 hover:bg-slate/5">
                <td className="p-3 font-medium text-ink">{row.country ?? "—"}</td>
                <td className="p-3 text-right text-ink tabular-nums">
                  {formatNumber(row.impressions)}
                </td>
                <td className="p-3 text-right text-ink tabular-nums">
                  {formatNumber(row.clicks)}
                </td>
                <td className="p-3 text-right text-ink tabular-nums">
                  {formatNumber(extractResultsFromInsightRow(row))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
