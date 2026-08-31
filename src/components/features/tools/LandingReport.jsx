"use client";

import SpeedBlock from "@/components/features/platform/panels/LandingPanel/SpeedBlock";
import WorkingList from "@/components/features/platform/panels/LandingPanel/WorkingList";
import FindingCard from "@/components/features/platform/panels/LandingPanel/FindingCard";
import { countLine, groupBySeverity } from "@/components/features/platform/panels/LandingPanel/auditPresentation";
import PageFirstScreen from "./PageFirstScreen";

/**
 * The free landing-page read, rendered with the product's own report components.
 *
 * ⚠️ THE SUBSTANTIVE PARTS ARE THE REAL ONES, AND THE GENERIC RENDERER WAS NOT
 * GOOD ENOUGH. This tool runs the identical engine as the Landing Page panel —
 * same brief, same premium tier, same two viewports, same speed wait — and was
 * then throwing most of the answer away on the way to the screen. Everything
 * below came out of comparing the two side by side:
 *
 *   - SPEED WAS RENDERING NOTHING AT ALL. The old block read
 *     `speed.performance_score`, which does not exist: the reading is
 *     `speed.paid.lab.performance_score`, behind accessors that also handle the
 *     field-versus-lab distinction. Every free report silently omitted Google's
 *     number. SpeedBlock reads it correctly and adds the causes, the
 *     phone-versus-desktop diagnosis, and the provenance line that stops a
 *     simulated run being presented as a measurement of real visitors.
 *   - EFFORT WAS COMPUTED, STORED AND NEVER SHOWN. The model grades every finding
 *     as a copy change, some work, or a bigger job — the axis an agency gives you
 *     and a page checker does not — and the generic card dropped it.
 *   - CITED SOURCES WERE DROPPED TOO, so claims that had a checkable source
 *     rendered as bare assertions.
 *   - SEVERITY WAS PRINTED ON EVERY ROW. groupBySeverity says it once per run
 *     instead, because per-row it read "Worth fixing" four times in five and
 *     spent the start of every line on its least informative word.
 *   - THE ABOVE-THE-FOLD COMPARISON WAS MISSING ENTIRELY, which is the section
 *     that most makes the read feel like somebody looked.
 *
 * ⚠️ NO CROP UNDER EACH FINDING, DELIBERATELY, AND THIS REVERSES WHAT THIS TOOL
 * SHIPPED WITH. The panel tried exactly that and moved away: the screenshot was
 * evidence for a claim nobody was disputing, and it pushed the next finding a
 * full screen down. The pictures live in one place, above the findings.
 *
 * ⚠️ WHAT IT DOES NOT REUSE, and why — the same list LeadAuditReport keeps.
 * AuditReport pulls in PageAnalyzed (useProducts, an authenticated hook),
 * FirstScreen and PageDrawer (both need a stored audit id and a page-shots row
 * keyed by user folder). None of that exists for a stranger, so reaching for
 * AuditReport wholesale would 401 a public page.
 */

/** Same dots as the signed-in report, so the two reports read as one product. */
const DOT_SEVERITY = { critical: "bg-apricot", important: "bg-amber", minor: "bg-slate/40" };

export default function LandingReport({ result, token }) {
  const findings = Array.isArray(result?.findings) ? result.findings : [];

  return (
    <div className="mt-10 space-y-8">
      <SpeedBlock speed={result.speed} />

      {/* ⚠️ WHAT WORKS COMES BEFORE WHAT TO CHANGE, ON PURPOSE. An owner handed a
          list of complaints will happily "improve" the two things carrying their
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
          /* ⚠️ AN <ol> WITH ITS OWN DRAWN NUMBERS, AND THE NUMBERING RUNS STRAIGHT
             THROUGH THE GROUPS. Restarting under each heading would turn one
             ranked to-do list into three unrelated ones. */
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
