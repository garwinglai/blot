"use client";

import PlanContextRow from "../PlanBriefView/v5/PlanContext/PlanContextRow";

/**
 * One non-blocking finding, as a row.
 *
 * The advisory's own title is the sentence the owner needs ("3 things to fix on
 * your landing page"), so it reads as the value. The label column says what the
 * finding is ABOUT, which is what makes a stack of them scannable.
 *
 * Findings are words with no viewer to point at the page section they describe —
 * checkPlanDestination writes them to be locatable from their own text — so the
 * steps stay verbatim inside the aside.
 */
const LABELS = {
  destination_changed: "Landing page",
  destination_unreadable: "Landing page",
  destination_findings: "Landing page",
  landing_page: "Landing page",
  instagram_identity: "Instagram",
  pixel_event: "Pixel",
};

export function advisoryLabel(id) {
  return LABELS[id] || "Worth a look";
}

export default function AdvisoryRow({ advisory }) {
  const { id, title, why, url, steps } = advisory || {};
  const hasAside = !!(why || url || steps?.length);

  return (
    <PlanContextRow
      label={advisoryLabel(id)}
      aside={
        hasAside ? (
          <div className="space-y-2">
            {why && <p>{why}</p>}
            {url && (
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block break-all text-plum transition-colors hover:text-plum/80"
              >
                {url}
              </a>
            )}
            {steps?.length > 0 && (
              <ol className="space-y-1.5">
                {steps.map((s, i) => (
                  <li key={i} className="flex gap-2 leading-relaxed">
                    <span className="shrink-0 tabular-nums text-slate/70">{i + 1}.</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ) : null
      }
    >
      {title}
    </PlanContextRow>
  );
}
