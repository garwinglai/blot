"use client";

import SpeedBlock from "@/components/features/platform/panels/LandingPanel/SpeedBlock";
import WorkingList from "@/components/features/platform/panels/LandingPanel/WorkingList";
import { presentVerdict } from "@/components/features/platform/panels/LandingPanel/auditPresentation";
import SignupWall from "./SignupWall";
import LeadPageShots from "./LeadPageShots";
import { isSpeedOnly } from "@/lib/onboarding/leadAuditShape";

/**
 * The landing-page read, as a stranger sees it.
 *
 * ⚠️ The substantive parts are the real components: SpeedBlock, WorkingList and
 * presentVerdict come straight from the Landing Page panel, so Google's number,
 * the tag-gap reasoning and the verdict wording are identical before and after
 * signup. Only the layout scaffolding is written here.
 *
 * ⚠️ What it deliberately does not reuse: AuditReport pulls in PageAnalyzed
 * (which calls useProducts, an authenticated hook), FirstScreen and PageDrawer
 * (both need a stored audit id and screenshots in the page-shots bucket, keyed
 * by user folder). None of those exist pre-signup, so reaching for AuditReport
 * wholesale would mean a 401 on a public page and two empty sections.
 *
 * ⚠️ Order matches the signed-in report: what it was read as, the read, how
 * fast, what's already right, then what to change. What's working comes before
 * what to change on purpose — an owner acting on a list of complaints will
 * happily "improve" the two things carrying their page.
 */
export default function LeadAuditReport({ audit, onUnlock }) {
  if (!audit) {
    return (
      <p className="text-sm text-slate">
        Blot could not get into your landing page. You can point it at the page again once you
        are signed in, where it has a few more ways in.
      </p>
    );
  }

  /**
   * ⚠️ The pre-signup shape has its own layout and must not reach
   * presentVerdict: that function reads any status other than "ok" as a
   * failure, so a perfectly good measurement would come back wearing the red
   * "we could not open your page" header. It's shared with the signed-in
   * panel, where the rule is right, so the branch belongs here instead.
   *
   * ⚠️ What's missing from this branch is missing on purpose: no page_type, no
   * summary, no working list. All three come out of the vision call, which
   * runs after signup rather than costing a stranger the wait to produce
   * findings the wall then withholds. See readLeadPageSpeed.
   */
  if (isSpeedOnly(audit)) {
    return (
      <div className="h-full min-h-0 space-y-6 overflow-y-auto pr-2 pb-16">
        {/* Their own page, borrowed from the brand crawl's capture — the only
            thing here that proves Blot opened the site rather than looked it up.
            The analyze route attaches it; see the note there. */}
        <LeadPageShots audit={audit} />

        {audit.speed ? (
          <SpeedBlock speed={audit.speed} />
        ) : (
          <section>
            <h3 className="mb-1.5 text-[13px] font-semibold uppercase tracking-wide text-ink">
              How fast it loads
            </h3>
            {/* ⚠️ Names whose measurement it is: "We could not measure it" reads
                as Blot failing, while Google declining to measure a page from a
                given region is a different fact. */}
            <p className="text-[13px] leading-relaxed text-slate">
              Google would not return a speed reading for this page. It happens with pages behind a
              login or a country block. You can ask for it again from inside.
            </p>
          </section>
        )}

        {/* ⚠️ No section heading, deliberately: the wall's own sentence begins
            "Analyze the rest inside the app", so a heading above it would say
            the same thing twice an inch apart. */}
        <SignupWall read={false} onUnlock={onUnlock} />
      </div>
    );
  }

  return <FullAudit audit={audit} onUnlock={onUnlock} />;
}

/**
 * The full audit shape: an older row from before the pre-signup read was
 * scoped down to speed-only, or a cached audit reused via findReusableAnalysis.
 */
function FullAudit({ audit, onUnlock }) {
  const verdict = presentVerdict(audit);

  return (
    <div className="h-full min-h-0 space-y-6 overflow-y-auto pr-2 pb-16">
      {/* A failed read gets its own header. "Your page is fine" and "nobody
          could open your page" must never look the same. */}
      {verdict?.failed && (
        <header>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full bg-apricot" />
            <h2 className="text-[16px] font-semibold leading-tight text-ink">{verdict.label}</h2>
          </div>
          {verdict.detail && <p className="mt-1 text-[13.5px] leading-snug text-slate">{verdict.detail}</p>}
        </header>
      )}

      {audit.page_type && !verdict?.failed && (
        <section>
          <h3 className="mb-1.5 text-[13px] font-semibold uppercase tracking-wide text-ink">
            The read
          </h3>
          {/* ⚠️ Shown verbatim, which is the point: Blot picks a frame for the
              page and every finding hangs off it, so a wrong frame (reading a
              free-trial signup as a checkout, say) is caught in one glance
              instead of buried in the findings it produced. */}
          <p className="text-[13px] text-slate">Judged as {lowerFirst(audit.page_type)}</p>
          {audit.summary && (
            <p className="mt-1.5 text-[14px] leading-relaxed text-ink">{audit.summary}</p>
          )}
        </section>
      )}

      {/* ⚠️ The evidence, before the verdict's consequences: a stranger is being
          told what's wrong with their page by something that hasn't yet shown
          them it looked at it. */}
      {!verdict?.failed && <LeadPageShots audit={audit} />}

      <SpeedBlock speed={audit.speed} />

      {!verdict?.failed && (
        <>
          <WorkingList items={audit.working || []} />
          <SignupWall
            total={audit.locked_findings || 0}
            onUnlock={onUnlock}
          />
        </>
      )}
    </div>
  );
}

// "a free trial signup" reads as part of the sentence; "A free trial signup"
// reads as a label that wandered into one.
function lowerFirst(text) {
  return typeof text === "string" && text ? text[0].toLowerCase() + text.slice(1) : text;
}
