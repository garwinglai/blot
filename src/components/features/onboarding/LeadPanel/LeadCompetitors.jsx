"use client";

import { LockClosedIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import CompetitorReport from "@/components/features/research/CompetitorReport";
import { SCRIPT } from "@/content/onboardingScript";

/**
 * Three competitors, how they buy, their longest-running ads, and Blot's read.
 *
 * ⚠️ The ads and the snapshot are free, the recommendations are not. Every ad
 * here is a public Ad Library entry the visitor could look up themselves, and
 * the snapshot is observation about ads they can go check — giving both away
 * is the only demonstration on this page that Blot has judgment rather than an
 * API key. What's walled is the instruction: what this business should do
 * about it. leadStore.toPublicCompetitors draws that line server-side, so
 * nothing here can leak it by accident.
 *
 * ⚠️ The set itself is drawn by the shared CompetitorReport, which the
 * signed-in panel also uses — same payload, same component, since the claim
 * copies this straight into competitor_research_runs. What stays here is what
 * only this surface has: the "first pass" framing, and the wall.
 *
 * ⚠️ Not Meta's official API: `ads_archive` structurally excludes US commercial
 * ads, so this is the public Ad Library website via ScrapeCreators, the same
 * source the signed-in Research panel reads.
 */
export default function LeadCompetitors({ competitors, businessName, onUnlock }) {
  const brands = competitors?.brands || [];
  // `keywords` is the list; `keyword` is what rows written before the search
  // took several terms carry.
  const terms = competitors?.keywords?.length
    ? competitors.keywords
    : [competitors?.keyword].filter(Boolean);
  if (!brands.length) return <NoneFound terms={terms} onUnlock={onUnlock} />;

  const locked = competitors?.locked_winners || 0;

  return (
    // No @container here on purpose: LeadPanel's root already opens one, and a
    // nested one would re-resolve the brand grids against a box two paddings
    // narrower, quietly moving every breakpoint.
    <div className="h-full min-h-0 space-y-7 overflow-y-auto pr-2 pb-16">
      {/**
        * ⚠️ The search terms are the header: what a reader can't deduce is what
        * Blot searched and that they can search differently later. Everything
        * else about the tab, the sections below already say better than a
        * paragraph up top could.
        */}
      <header>
        {terms.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[12.5px] text-slate">Searched</span>
            {terms.map((t) => (
              <span
                key={t}
                className="rounded-full bg-ink/[0.07] px-2.5 py-1 text-[12.5px] font-medium leading-none text-ink"
              >
                {t}
              </span>
            ))}
          </div>
        )}
        <p className="mt-2 text-[12.5px] leading-relaxed text-slate">
          A quick first pass. After signup you can search any keyword or name a competitor.
          Longest-running ads first, because Meta publishes no spend or click-through.
        </p>
      </header>

      <CompetitorReport competitors={competitors} businessName={businessName} />

      {locked > 0 && <WinnersWall count={locked} businessName={businessName} onUnlock={onUnlock} />}
    </div>
  );
}

/**
 * ⚠️ The count is real and the bars are not, the same rule as SignupWall:
 * nothing here is a real sentence hidden behind a CSS filter, since a blurred
 * DOM node still hands its text to anyone who opens devtools. The patterns
 * never reach the browser at all.
 */
function WinnersWall({ count, businessName, onUnlock }) {
  return (
    <section className="rounded-xl border border-silver/30 bg-raised p-5">
      <div className="flex items-start gap-2.5">
        <LockClosedIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-[14.5px] font-semibold leading-tight text-ink">
            What {businessName || "your business"} should take from this
          </h3>
          <p className="mt-1 text-[13px] leading-relaxed text-slate">
            {count} {count === 1 ? "pattern" : "patterns"} from the longest runners, and what to do
            about each.
          </p>
        </div>
      </div>

      {/* Ragged widths on purpose. Bars of equal length read as a loading
          skeleton, which promises the content is about to arrive on its own. */}
      <ul className="mt-4 space-y-3" aria-hidden="true">
        {[["71%", "88%"], ["59%", "76%"], ["80%", "64%"]].slice(0, Math.max(2, Math.min(count, 3))).map((w, i) => (
          <li key={i} className="space-y-1.5">
            <div className="h-3 rounded bg-ink/12" style={{ width: w[0] }} />
            <div className="h-2 rounded bg-ink/7" style={{ width: w[1] }} />
          </li>
        ))}
      </ul>

      <button
        type="button"
        onClick={onUnlock}
        className="mt-5 w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90"
      >
        {SCRIPT.ready.cta}
      </button>
    </section>
  );
}

/**
 * The search ran and nobody cleared the bar.
 *
 * ⚠️ An empty search is not a failure and says so plainly: a run that searched
 * several terms and correctly found no competitor is nothing failing, so the
 * honest version says what was searched and what came back, which is also
 * what makes the offer below credible.
 *
 * ⚠️ It names both reasons because we cannot tell them apart: either our words
 * are not the words this trade advertises in, or this category genuinely
 * isn't buying Meta ads. The second is a real and useful finding for someone
 * about to spend money here, so it's said out loud rather than apologised for.
 *
 * ⚠️ It does not pretend signing up guarantees an answer. What's behind the
 * signup is a search they drive — their own keyword, a competitor they can
 * name — a real difference from three rounds of guessing, not a promise of
 * results we've just failed to find.
 */
function NoneFound({ terms, onUnlock }) {
  return (
    <div className="h-full min-h-0 overflow-y-auto pr-2 pb-16">
      <section className="rounded-xl border border-silver/30 bg-raised p-5">
        <div className="flex items-start gap-2.5">
          <MagnifyingGlassIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-[14.5px] font-semibold leading-tight text-ink">
              No competitor ads to show yet
            </h3>
            <p className="mt-1.5 text-[13px] leading-relaxed text-slate">
              {terms.length > 0
                ? "We searched a few keywords and nothing came back that we would call a competitor. Either those are not the words your trade advertises in, or the businesses around you are not running Meta ads right now."
                : "Nothing came back that we would call a competitor. Either we could not work out what your trade advertises in, or the businesses around you are not running Meta ads right now."}
            </p>
          </div>
        </div>

        {terms.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-1.5 pl-[26px]">
            <span className="text-[12.5px] text-slate">Searched</span>
            {terms.map((t) => (
              <span
                key={t}
                className="rounded-full bg-ink/[0.07] px-2.5 py-1 text-[12.5px] font-medium leading-none text-ink"
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="mt-4 rounded-xl border border-silver/30 bg-raised p-5">
        <h3 className="text-[14.5px] font-semibold leading-tight text-ink">
          Search it yourself inside
        </h3>
        <p className="mt-1.5 text-[13px] leading-relaxed text-slate">
          This was one quick automatic pass. With an account you can search any keyword you like, or
          name a competitor and read their whole Meta ad library.
        </p>
        <button
          type="button"
          onClick={onUnlock}
          className="mt-4 w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90"
        >
          {SCRIPT.ready.cta}
        </button>
      </section>
    </div>
  );
}
