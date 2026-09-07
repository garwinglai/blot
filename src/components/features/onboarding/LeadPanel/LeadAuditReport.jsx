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
 * ⚠️ THE SUBSTANTIVE PARTS ARE THE REAL COMPONENTS. SpeedBlock, WorkingList and
 * presentVerdict come straight from the Landing Page panel, so Google's number,
 * the tag-gap reasoning and the verdict wording are identical before and after
 * signup. Only the layout scaffolding is written here, and only because the
 * signed-in report's own scaffolding needs things this page cannot have.
 *
 * ⚠️ WHAT IT DELIBERATELY DOES NOT REUSE, and why. AuditReport pulls in
 * PageAnalyzed (which calls useProducts, an authenticated hook), FirstScreen and
 * PageDrawer (both need a stored audit id and screenshots in the page-shots
 * bucket, which is keyed by user folder). None of those exist yet. Reaching for
 * AuditReport wholesale would mean a 401 on a public page and two empty sections.
 *
 * ⚠️ ORDER MATCHES THE SIGNED-IN REPORT: what it was read as, the read, how
 * fast, what is already right, then what to change. What is WORKING comes before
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
   * ⚠️ THE PRE-SIGNUP SHAPE HAS ITS OWN LAYOUT AND MUST NOT REACH presentVerdict.
   * That function reads any status other than "ok" as a FAILURE, so a perfectly
   * good measurement would come back wearing the red "we could not open your
   * page" header. It is shared with the signed-in panel, where the rule is right,
   * so the branch belongs here rather than in it.
   *
   * ⚠️ WHAT IS MISSING FROM THIS BRANCH IS MISSING ON PURPOSE. No page_type, no
   * summary, no working list: all three come out of the vision call, and that
   * call moved to after signup because it cost 85 seconds in front of a stranger
   * to produce findings the wall then withheld from them. See readLeadPageSpeed.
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
            {/* ⚠️ NAMES WHOSE MEASUREMENT IT IS. "We could not measure it" reads
                as Blot failing; Google declining to measure a page from a given
                region is a different fact, and this reader knows the difference. */}
            <p className="text-[13px] leading-relaxed text-slate">
              Google would not return a speed reading for this page. It happens with pages behind a
              login or a country block. You can ask for it again from inside.
            </p>
          </section>
        )}

        {/* ⚠️ NO SECTION HEADING, DELIBERATELY, AND IT IS THE COPY THAT REMOVED
            IT. "The rest of the read" sat here until the wall's own sentence
            began "Analyze the rest inside the app" — two headings saying the
            same thing, an inch apart. The card is a whole statement now and
            introducing it would only slow it down. */}
        <SignupWall read={false} onUnlock={onUnlock} />
      </div>
    );
  }

  return <FullAudit audit={audit} onUnlock={onUnlock} />;
}

/**
 * A lead captured before the pre-signup read was cut back, or one handed a
 * cached audit by findReusableAnalysis. Unchanged from what it always was.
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
          {/* ⚠️ SHOWN VERBATIM, WHICH IS THE POINT. Blot picks a frame for the
              page and every finding hangs off it. On blot.dev it once read a
              free-trial signup as a checkout and said to put $59/month on the
              first screen. On screen, that is caught in one glance. */}
          <p className="text-[13px] text-slate">Judged as {lowerFirst(audit.page_type)}</p>
          {audit.summary && (
            <p className="mt-1.5 text-[14px] leading-relaxed text-ink">{audit.summary}</p>
          )}
        </section>
      )}

      {/* ⚠️ THE EVIDENCE, BEFORE THE VERDICT'S CONSEQUENCES. A stranger is being
          told what is wrong with their page by something that has not yet shown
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
