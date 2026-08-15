"use client";

import ChallengeTable from "./ChallengeTable";

/**
 * One section of the terms: heading, a line of setup, then the table.
 *
 * All three share this shape so the reader learns it once. The intro earns its
 * place by framing what the rows are, never by summarizing them — a line that
 * restates the table is the section printed twice.
 */
export default function ChallengeSection({
  label,
  intro,
  rows,
  interval,
  planId = null,
  numbered = false,
}) {
  return (
    <div className="mt-8">
      <p className="text-base font-semibold text-ink">{label}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-slate">{intro}</p>
      <ChallengeTable rows={rows} interval={interval} planId={planId} numbered={numbered} />
    </div>
  );
}
