"use client";

import SpeedBlock from "@/components/features/platform/panels/LandingPanel/SpeedBlock";
import WorkingList from "@/components/features/platform/panels/LandingPanel/WorkingList";
import FindingCard from "@/components/features/platform/panels/LandingPanel/FindingCard";
import { countLine, groupBySeverity } from "@/components/features/platform/panels/LandingPanel/auditPresentation";
import PageFirstScreen from "./PageFirstScreen";

/**
 * The free landing-page read, rendered with the product's own report components.
 *
 * This tool runs the identical engine as the Landing Page panel (same brief,
 * premium tier, two viewports, speed wait), so it renders with the same
 * report components rather than a generic renderer, including the effort
 * grade on each finding, cited sources, and the above-the-fold comparison.
 *
 * No crop under each finding, deliberately: a screenshot per finding pushes
 * the next one a full screen down. The pictures live in one place, above the
 * findings.
 *
 * What it does not reuse: AuditReport pulls in PageAnalyzed (an authenticated
 * hook) and FirstScreen/PageDrawer (both need a stored audit id and a
 * page-shots row keyed by user folder). None of that exists for a stranger,
 * so reaching for AuditReport wholesale would 401 a public page.
 */

/** Same dots as the signed-in report, so the two reports read as one product. */
const DOT_SEVERITY = { critical: "bg-apricot", important: "bg-amber", minor: "bg-slate/40" };

export default function LandingReport({ result, token }) {
  const findings = Array.isArray(result?.findings) ? result.findings : [];

  return (
    <div className="mt-10 space-y-8">
      <SpeedBlock speed={result.speed} />

      {/* What works comes before what to change: an owner handed only a list
          of complaints will happily "improve" the two things carrying their
          page. Same ordering as the signed-in report. */}
      <WorkingList items={result.working || []} />

      <PageFirstScreen token={token} result={result} />

      <section>
        <div className="mb-1 flex items-baseline justify-between gap-3">
          <h3 className="text-[13px] font-semibold uppercase tracking-wide text-ink">
            {findings.length ? "What to change" : "Nothing to change"}
          </h3>
          {/* The scannable line that replaces a made-up score. */}
          {findings.length > 0 && <span className="text-[12px] text-slate">{countLine(findings)}</span>}
        </div>

        {findings.length === 0 ? (
          <p className="text-[13.5px] leading-snug text-slate">
            Blot read the whole page and found nothing that would cost you conversions.
          </p>
        ) : (
          /* An <ol> with its own drawn numbers, running straight through the
             groups: restarting under each heading would turn one ranked
             to-do list into three unrelated ones. */
          <ol className="list-none">
            {groupBySeverity(findings).map((group) => (
              <li key={group.severity}>
                {/* Severity said once per run instead of once per row. */}
                <p className="mt-3.5 mb-1.5 flex items-center gap-1.5 first:mt-1">
                  <span className={`h-1.5 w-1.5 rounded-full ${DOT_SEVERITY[group.severity]}`} />
                  <span className="text-[12px] font-medium text-slate">{group.label}</span>
                </p>
                <ol className="list-none space-y-3">
                  {group.items.map(({ finding, index }) => (
                    <FindingCard key={index} finding={finding} index={index} />
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        )}
      </section>

      {result.third_party?.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-[13px] font-semibold uppercase tracking-wide text-ink">
            Whose code runs on this page
          </h3>
          <p className="text-[13.5px] leading-relaxed text-slate">{result.third_party.join(", ")}</p>
        </section>
      )}
    </div>
  );
}
