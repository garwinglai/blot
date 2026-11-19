"use client";

import { useState } from "react";
import { readFindings } from "@/lib/ads/report/readFindings";
import ReportSection from "./ReportSection";
import FindingRow from "./FindingRow";

/**
 * What Blot found: the read as three to five rows, each a one-line point that opens to its why.
 *
 * ⚠️ RETURNS NULL FOR AN ESSAY. Reads written before 2026-11-18 are six-section markdown, and
 * readFindings declines them, so ReportTab falls back to the old render for those. Never force
 * an essay into rows: its headings are not findings.
 *
 * While the read streams every row stays open, so the words appear as Blot writes them and the
 * auto-scroll has something to follow. Settled, only the first is open.
 */
export default function ReportFindings({ body, visuals, landingPages = [], streaming = false }) {
  const [openIndex, setOpenIndex] = useState(0);
  const read = readFindings(body);
  if (!read) return null;

  // A Page finding links to the page read the analysis quoted (the stored audit, never a new one).
  const pageAuditId = landingPages[0]?.audit_id || null;

  return (
    <ReportSection title="What Blot found">
      {read.lead && <p className="mb-3 text-[13px] leading-relaxed text-ink/80">{read.lead}</p>}
      <div className="overflow-hidden rounded-xl bg-card">
        {read.findings.map((f, i) => (
          <FindingRow
            key={`${f.topic}-${i}`}
            finding={f}
            first={i === 0}
            open={streaming || openIndex === i}
            onToggle={streaming ? null : () => setOpenIndex(openIndex === i ? -1 : i)}
            creatives={visuals?.creatives}
            pageAuditId={f.topic === "Page" ? pageAuditId : null}
          />
        ))}
      </div>
    </ReportSection>
  );
}
