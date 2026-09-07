"use client";

import { LockClosedIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import CompetitorReport from "@/components/features/research/CompetitorReport";
import { SCRIPT } from "@/content/onboardingScript";

/**
 * Three competitors, how they buy, their longest-running ads, and Blot's read.
 *
 * ⚠️ THE ADS AND THE SNAPSHOT ARE FREE. THE RECOMMENDATIONS ARE NOT. Every ad
 * here is a public Ad Library entry the visitor could look up themselves, and
 * the snapshot is observation about ads they can go and check — giving both away
 * costs nothing and is the only demonstration on this page that Blot has
 * judgment rather than an API key. What is walled is the instruction: what THIS
 * business should do about it. leadStore.toPublicCompetitors draws that line
 * server-side, so nothing here can leak it by accident.
 *
 * ⚠️ THE SET ITSELF IS DRAWN BY THE SHARED CompetitorReport, WHICH THE SIGNED-IN
 * PANEL ALSO USES. Same payload, same component: the claim copies this straight
 * into competitor_research_runs, so two renderers would be two versions of what
 * a competitor looks like. What stays here is what only this surface has — the
 * "first pass" framing, and the wall.
 *
 * ⚠️ NOT META'S OFFICIAL API. `ads_archive` structurally excludes US commercial
 * ads, so this is the public Ad Library website via ScrapeCreators — the same
 * source the signed-in Research panel reads, so the two never disagree.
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
        * ⚠️ THE SEARCH TERMS ARE THE HEADER. This opened with four stacked
        * paragraphs — a claim, a caveat, the chips, and a note — so the first
        * thing on a tab about competitors was a wall of 13px grey text, and the
        * ads started below the fold. "Brands advertising what you sell" was the
        * worst of them: the tab is called Competitors and the sections below say
        * it better than a sentence can.
        *
        * What survives is what a reader cannot deduce: what Blot searched, and
        * that they can search differently later.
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
 * ⚠️ THE COUNT IS REAL AND THE BARS ARE NOT. Same rule as SignupWall: nothing
 * here is a real sentence hidden behind a CSS filter, because a blurred DOM node
 * still hands its text to anyone who opens devtools. The patterns never reach
 * the browser at all. This draws the shape and says how many there are, which is
 * what separates a wall from a bluff.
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
 * ⚠️ THIS TAB USED TO NOT EXIST IN THIS CASE, AND THAT WAS THE WORSE ANSWER. An
 * empty search returned null, nothing was stored, and the visitor got a greyed
 * out tab beside a warning triangle reading "finding who else advertises here
 * failed" — for a run that searched seven terms, looked at fifty-seven
 * advertisers, and correctly refused to show a cholesterol affiliate as their
 * competitor. Nothing failed. The honest version says what was searched and what
 * came back, which is also the only thing that makes the offer below credible.
 *
 * ⚠️ IT NAMES BOTH REASONS BECAUSE WE CANNOT TELL THEM APART. Either our words
 * are not the words this trade advertises in, or this category genuinely is not
 * buying Meta ads. The second is a real and useful finding for someone about to
 * spend money here, so it is said out loud rather than apologised for.
 *
 * ⚠️ AND IT DOES NOT PRETEND SIGNING UP GUARANTEES AN ANSWER. What is behind the
 * signup is a search THEY drive — their own keyword, a competitor they can name
 * — which is a real difference from three rounds of guessing. Promising results
 * we have just failed to find would be the one thing this reader punishes.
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
