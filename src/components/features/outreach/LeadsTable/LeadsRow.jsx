"use client";

import { TrashIcon } from "@heroicons/react/24/outline";
import { deleteLead } from "@/hooks";

// Render cell based on format
function renderCell(format, value) {
  if (!value) return <span className="text-slate/50">—</span>;

  switch (format) {
    case "email":
      return (
        <a href={`mailto:${value}`} className="text-plum hover:underline">
          {value}
        </a>
      );
    case "url":
      try {
        const url = value.startsWith("http") ? value : `https://${value}`;
        const hostname = new URL(url).hostname.replace("www.", "");
        return (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-plum hover:underline"
          >
            {hostname}
          </a>
        );
      } catch {
        return <span className="text-ink">{value}</span>;
      }
    case "number":
      return <span className="text-ink">{value}</span>;
    case "boolean":
      return value ? (
        <span className="text-xs bg-plum/20 text-plum px-2 py-0.5 rounded-full">
          Yes
        </span>
      ) : (
        <span className="text-slate/50">—</span>
      );
    default:
      // text or unknown
      const text = String(value);
      return (
        <span className="text-ink" title={text.length > 50 ? text : undefined}>
          {text.length > 50 ? text.slice(0, 50) + "..." : text}
        </span>
      );
  }
}

export function LeadsRow({ lead, columns, mutate }) {
  const handleDelete = async () => {
    if (!confirm("Delete this lead?")) return;
    try {
      await deleteLead(lead.id, mutate);
    } catch (err) {
      console.error("Failed to delete lead:", err);
    }
  };

  // Get value from enrichments by enrichmentId (enrichments stored as object keyed by ID)
  const getEnrichmentValue = (column) => {
    // New structure: enrichments is an object keyed by enrichmentId
    if (column.enrichmentId) {
      const enrichment = lead.enrichments?.[column.enrichmentId];
      if (!enrichment?.result?.length) return null;
      return enrichment.result[0];
    }

    // Legacy fallback: enrichments as array with index
    if (column.index !== undefined && Array.isArray(lead.enrichments)) {
      const enrichment = lead.enrichments[column.index];
      if (!enrichment?.result?.length) return null;
      return enrichment.result[0];
    }

    return null;
  };

  return (
    <tr className="group border-b border-silver/30 hover:bg-silver/10 transition-colors">
      {columns.map((col) => {
        // Check if this is a special fallback column
        let value;
        if (col.key === "title") {
          value = lead.title;
        } else if (col.key === "email") {
          value = lead.email;
        } else if (col.key === "verified") {
          value = lead.verified;
        } else {
          value = getEnrichmentValue(col);
        }

        return (
          <td
            key={col.key}
            className="px-3 py-3 text-sm max-w-[180px] truncate"
          >
            {renderCell(col.format, value)}
          </td>
        );
      })}
      <td className="px-3 py-3 text-right">
        <div className="opacity-0 group-hover:opacity-100 transition-opacity">
          <button
            onClick={handleDelete}
            className="p-1.5 text-slate hover:text-red-500 rounded-md hover:bg-silver/30 transition-colors"
            aria-label="Delete lead"
          >
            <TrashIcon className="w-4 h-4" />
          </button>
        </div>
      </td>
    </tr>
  );
}
