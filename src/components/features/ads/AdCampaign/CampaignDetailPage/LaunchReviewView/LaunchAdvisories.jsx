"use client";

import { useState } from "react";
import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import LandingPagePreview from "@/components/features/ads/LandingPagePreview";

// The non-blocking half of the pre-launch answer, in the order the owner needs it:
//   "Worth fixing first" — true, costly, still their call to launch anyway.
//   "Blot also checked"  — the receipts. A check that passes leaves no other trace in the
//                          product, so without this line the owner can't tell it ran.
//
// Kept out of "Before you can launch": those rows are the gaps that stop the push, each with
// its own fix-it control. Mixing a warning in would either read as a blocker or teach the owner
// that unchecked rows are optional. Separate headings, no checkboxes, no gate-shaped CTAs.
//
// Shares the SWR key with PreLaunchGates, so mounting both costs one request.
export default function LaunchAdvisories({ planId, planData = null }) {
  const { advisories, verified } = useLaunchChecks(planId);
  const [pageOpen, setPageOpen] = useState(false);
  if (!advisories.length && !verified.length) return null;

  // The landing-page findings can be SHOWN, not just described. Same preview the plan card in
  // chat and the analysis report open, so the owner sees the marked page wherever they're
  // reading the finding.
  const check = planData?.destination_check;
  const pageFindings = check?.status === "issues" ? check.findings || [] : [];

  return (
    <>
      {advisories.length > 0 && (
        <section>
          <h3 className="mb-2 text-[15px] font-semibold text-ink">Worth fixing first</h3>
          <p className="mb-3 text-[12px] text-slate/70">
            None of these stop you launching. They&apos;re what Blot would sort out first.
          </p>
          <div className="space-y-2">
            {advisories.map((a) => (
              <div key={a.id} className="rounded-lg border border-ink/10 bg-coal/[0.02] p-3">
                <p className="text-[13px] font-semibold text-ink">{a.title}</p>
                {a.why && <p className="mt-0.5 text-[12px] leading-relaxed text-slate">{a.why}</p>}
                {a.url && (
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-block break-all text-[12px] text-plum transition-colors hover:text-plum/80"
                  >
                    {a.url}
                  </a>
                )}
                {a.steps?.length > 0 && (
                  <ol className="mt-2 space-y-1">
                    {a.steps.map((s, i) => (
                      <li key={i} className="flex gap-2 text-[12px] leading-snug text-slate">
                        <span className="shrink-0 tabular-nums text-slate/50">{i + 1}.</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                )}
                {a.id === "destination_findings" && pageFindings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPageOpen(true)}
                    className="mt-2 text-[12px] font-medium text-plum transition-colors hover:text-plum/80"
                  >
                    See them on your page
                  </button>
                )}
              </div>
            ))}
          </div>

          {pageFindings.length > 0 && (
            <LandingPagePreview
              isOpen={pageOpen}
              onClose={() => setPageOpen(false)}
              source={{
                request: { planId },
                title: `${pageFindings.length} recommendation${pageFindings.length === 1 ? "" : "s"} before you launch`,
                detail: "Click one to jump to it on your page. You make the changes, Blot can't edit your page.",
                url: check.url,
                findings: pageFindings.map((f) => ({ issue: f.issue, label: f.fix, viewport: f.viewport, section: f.section })),
              }}
            />
          )}
        </section>
      )}

      {verified.length > 0 && (
        <section>
          <h3 className="mb-2 text-[15px] font-semibold text-ink">Blot also checked</h3>
          <div className="space-y-2">
            {verified.map((v) => (
              <div key={v.id} className="flex items-start gap-3 rounded-lg border border-ink/10 bg-coal/[0.02] p-3">
                <div className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-plum">
                  <svg className="h-3 w-3 text-cream" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                    <path d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-ink">{v.title}</p>
                  {v.detail && <p className="mt-0.5 text-[12px] leading-snug text-slate">{v.detail}</p>}
                  {v.url && (
                    <a
                      href={v.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block break-all text-[12px] text-plum transition-colors hover:text-plum/80"
                    >
                      {v.url}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
