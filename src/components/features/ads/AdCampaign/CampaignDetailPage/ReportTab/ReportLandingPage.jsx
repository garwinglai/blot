"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { presentVerdict, effortLabel, groupBySeverity } from "@/components/features/platform/panels/LandingPanel/auditPresentation";
import { hostOf } from "@/lib/utils/webUrl";
import { ageInWords } from "@/lib/utils/ageInWords";

/**
 * The page the money lands on, inside the campaign report.
 *
 * ⚠️ IT SPELLS THE FINDINGS OUT. The first version was a verdict, a count and a button, which asks
 * someone mid-way through a report to leave it to find out what "4 things to fix" are — and the
 * answer turns out to be four short lines that would have fitted right here. The report is where the
 * owner decides what to do; making them navigate to learn what the options even are is the tax.
 *
 * ⚠️ AND IT IS NOT THE PANEL. What stays behind the button is everything that needs the page on
 * screen to make sense: each finding located on a screenshot of their own site at the right scroll
 * position, both devices, the speed measurement with Google's own causes, and the list of what is
 * already working. The split is deliberate — the action and the why here, the how and the where
 * there. Duplicating the panel in a 1-column report would be worse than the pointer was.
 *
 * The button opens THAT read (`auditId`), never a fresh one. A new analysis here would charge the
 * owner for a vision call to tell them what is already on the screen.
 */

const TONE = { good: "text-sage-deep", warn: "text-amber-deep", bad: "text-apricot-deep" };

// Why this page was opened, in the owner's words. The enum is Meta's funnel step; nobody outside
// Ads Manager calls it "initiate_checkouts".
const STAGE = {
  landing_page_views: "the page loading",
  add_to_carts: "adding to cart",
  initiate_checkouts: "starting checkout",
  purchases: "buying",
  leads: "filling in the form",
};

export default function ReportLandingPage({ pages = [] }) {
  const { openPanel } = useWorkspace();
  // Absent on every report written before the analyzer shared the page engine, so history degrades
  // to what it always showed rather than to an empty heading.
  if (!pages?.length) return null;

  return (
    <div className="mt-8 border-t border-slate/10 pt-6">
      <h3 className="text-[14px] font-semibold text-ink">{pages.length > 1 ? "The pages the ads land on" : "The page the ads land on"}</h3>
      <div className="mt-4 space-y-7">
        {pages.map((page) => (
          <Page key={page.audit_id} page={page} onOpen={() => openPanel("landing", { auditId: page.audit_id })} />
        ))}
      </div>
    </div>
  );
}

function Page({ page, onOpen }) {
  const verdict = presentVerdict({ status: "ok", verdict: page.verdict });
  const groups = groupBySeverity(page.findings || []);
  // Findings past the cap are still counted — a report that quietly showed 6 of 14 would read as
  // the whole list.
  const hidden = Math.max(0, (page.finding_count || 0) - (page.findings || []).length);

  return (
    <div>
      <p className="text-[13px] text-ink">
        <span className="font-medium">{hostOf(page.url)}</span>
        {page.page_type ? <span className="text-slate"> · {page.page_type.toLowerCase()}</span> : null}
      </p>
      <p className="mt-0.5 text-[12px] text-slate">
        {page.weak_stage && STAGE[page.weak_stage]
          ? `Read because ${STAGE[page.weak_stage]} is where people are dropping off`
          : "Read as a routine check on where the money lands"}
        {/* ⚠️ THE AGE IS STATED, NOT IMPLIED. A reused read can be a week old and the owner may have
            changed the page since — they cannot judge whether to trust it without knowing when it
            happened, and asking the model to say so was dropped three times running. */}
        {page.reused && page.analyzed_at ? ` · read ${ageInWords(page.analyzed_at)}` : null}
      </p>

      <p className={`mt-2.5 text-[13px] font-medium ${TONE[verdict?.tone] || "text-ink"}`}>{verdict?.label}</p>
      {page.summary && <p className="mt-1 text-[13px] text-ink/75 leading-relaxed">{page.summary}</p>}

      {groups.map((group) => (
        <div key={group.severity} className="mt-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-slate">{group.label}</p>
          <ol className="mt-1.5 space-y-2.5">
            {group.items.map(({ finding, index }) => (
              <li key={index} className="flex gap-2">
                <span className="text-[12px] text-slate tabular-nums leading-relaxed">{index}.</span>
                <div className="min-w-0">
                  <p className="text-[13px] text-ink leading-snug">
                    {finding.action}
                    <span className="text-slate font-normal"> · {effortLabel(finding.effort).toLowerCase()}</span>
                  </p>
                  {finding.issue && <p className="mt-0.5 text-[12px] text-ink/60 leading-relaxed">{finding.issue}</p>}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ))}

      {/* The verdict already says "Ready for paid traffic" in this case, so this only fires when a
          read came back with neither findings nor a summary — a shape that should not happen, and
          renders as an empty gap if nothing catches it. */}
      {!page.finding_count && !page.summary && <p className="mt-2 text-[13px] text-ink/70">Nothing on this page needs fixing.</p>}

      <button
        type="button"
        onClick={onOpen}
        className="mt-3.5 inline-flex items-center gap-1 text-[12px] font-medium text-plum transition-colors hover:text-plum/80"
      >
        {/* The label says what is actually behind it. "View page analysis" beside a list of findings
            reads as "the same list again", and nobody clicks that. */}
        {buttonLabel(page, hidden)}
        <ArrowRightIcon className="w-3 h-3" />
      </button>
    </div>
  );
}

/** What the click buys, named. Leads with the thing they cannot see from here. */
function buttonLabel(page, hidden) {
  const parts = [];
  if (hidden) parts.push(`${hidden} more`);
  if (page.finding_count) parts.push("where each one is on the page");
  if (page.working_count) parts.push(`${page.working_count} already working`);
  return parts.length ? `See ${parts.join(", ")}` : "Open the full page analysis";
}

export const __test__ = { buttonLabel };
