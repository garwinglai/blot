"use client";

import { useState } from "react";
import RowShell from "./RowShell";
import CopyExpansion from "./CopyExpansion";

/**
 * Copy row — summary view with variant counts. Click to expand into
 * CopyExpansion for editing the 5/5/5 primary_texts / headlines /
 * descriptions arrays (Meta's recommended creative variation budget).
 */
export default function CopyRow({ creative, locked, filled, onUpdate, onLockToggle }) {
  const [expanded, setExpanded] = useState(false);
  const copy = creative?.copy || { primary_texts: [], headlines: [], descriptions: [] };

  const primaryCount = (copy.primary_texts || []).filter((p) => p?.text?.trim()).length;
  const headlineCount = (copy.headlines || []).filter((h) => h?.text?.trim()).length;
  const descCount = (copy.descriptions || []).filter((d) => d?.text?.trim()).length;

  return (
    <RowShell
      title="Copy"
      summary={`${primaryCount} primary · ${headlineCount} headline · ${descCount} description`}
      filled={filled}
      locked={locked}
      onLockToggle={onLockToggle}
      inlineAction={
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="text-[11px] text-plum hover:underline"
        >
          {expanded ? "Collapse" : "Edit variants"}
        </button>
      }
    >
      {expanded ? (
        <CopyExpansion copy={copy} onUpdate={onUpdate} />
      ) : (
        <CopySummary copy={copy} />
      )}
    </RowShell>
  );
}

function CopySummary({ copy }) {
  const primary = firstText(copy.primary_texts);
  const headline = firstText(copy.headlines);
  if (!primary && !headline) {
    return <p className="text-[12px] text-slate/70">No copy yet. Expand to add variants.</p>;
  }
  return (
    <div className="text-[12px] space-y-1">
      {primary && (
        <p className="text-ink">
          <span className="text-slate/60 mr-1">Primary:</span> {truncate(primary, 100)}
        </p>
      )}
      {headline && (
        <p className="text-ink">
          <span className="text-slate/60 mr-1">Headline:</span> {truncate(headline, 60)}
        </p>
      )}
    </div>
  );
}

function firstText(arr) {
  if (!Array.isArray(arr)) return null;
  return arr.find((v) => v?.text?.trim())?.text || null;
}

function truncate(s, n) {
  if (s.length <= n) return s;
  return s.slice(0, n - 1) + "…";
}
