"use client";

import SpeedBlock from "./SpeedBlock";
import PageDrawer from "./PageDrawer";
import PageAnalyzed from "./PageAnalyzed";
import FirstScreen from "./FirstScreen";
import WorkingList from "./WorkingList";
import FindingCard from "./FindingCard";
import { presentVerdict, countLine, groupBySeverity } from "./auditPresentation";

/**
 * The report. One column, read straight through like a document: each section is a small heading
 * over plain content, with nothing boxed and nothing hidden. The whole page is in a drawer.
 *
 * What is working comes before what to change, so an owner does not "improve" what carries the page.
 *
 * Order: what was read, the read itself, how fast it is, what is right, what they see first, what
 * to change.
 */

const DOT_SEVERITY = { critical: "bg-apricot", important: "bg-amber", minor: "bg-slate/40" };

export default function AuditReport({ audit, previous, devices = [], drawerOpen, onCloseDrawer }) {
  const verdict = presentVerdict(audit);
  const findings = audit?.findings || [];
  // The findings about the first screen, so the section above the fold carries the analysis rather
  // than two screenshots and a caption.
  const foldFindings = findings.filter((f) => f.section === 1);

  return (
    <div className="relative h-full min-h-0">
      <div className="h-full min-h-0 overflow-y-auto pr-2 space-y-6">
        {/* Only a failed read gets a header, so "your page is fine" and "nobody could open your
          page" never look the same. */}
        {verdict?.failed && (
          <header>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full shrink-0 bg-apricot" />
              <h2 className="text-[16px] font-semibold text-ink leading-tight">{verdict.label}</h2>
            </div>
            {verdict.detail && (
              <p className="mt-1 text-[13.5px] text-slate leading-snug">{verdict.detail}</p>
            )}
          </header>
        )}

        {audit?.summary && (
          <section>
            <h3 className="text-[13px] font-semibold text-ink uppercase tracking-wide mb-1.5">
              The read
            </h3>
            <PageAnalyzed audit={audit} devices={devices} />
            <p className="mt-1.5 text-[14px] text-ink leading-relaxed">{audit.summary}</p>
          </section>
        )}

        <SpeedBlock speed={audit?.speed} previous={previous} />

        {!verdict?.failed && (
          <>
            <WorkingList items={audit?.working || []} />
            <FirstScreen auditId={audit?.id} devices={devices} findings={foldFindings} />

            <section>
              <div className="flex items-baseline justify-between gap-3 mb-1">
                <h3 className="text-[13px] font-semibold text-ink uppercase tracking-wide">
                  {findings.length ? "What to change" : "Nothing to change"}
                </h3>
                {findings.length > 0 && <span className="text-[12px] text-slate">{countLine(findings)}</span>}
              </div>
              {findings.length === 0 ? (
                <p className="text-[13.5px] text-slate leading-snug">
                  Blot read the whole page and found nothing that would cost you conversions.
                </p>
              ) : (
                <ol className="list-none">
                  {groupBySeverity(findings).map((group) => (
                    <li key={group.severity}>
                      {/* Severity said once per run instead of once per row — see groupBySeverity. */}
                      <p className="flex items-center gap-1.5 mt-3.5 mb-1.5 first:mt-1">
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
          </>
        )}
      </div>

      {drawerOpen && (
        <PageDrawer auditId={audit?.id} devices={devices} onClose={onCloseDrawer} />
      )}
    </div>
  );
}
