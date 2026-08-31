"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";

/**
 * The first thing a new account sees: the work Blot already did for them.
 *
 * ⚠️ THIS REPLACES THE FOUR-STEP TOUR, BUT ONLY FOR PEOPLE WHO HAVE SOMETHING TO
 * REVIEW. Signup moved to the end of onboarding, so most new accounts arrive
 * holding a finished brand read and a finished page analysis — and opening on
 * "here is how Blot works" would be an explanation offered to someone who has
 * just watched it work. Someone who came in through /signup directly has neither,
 * and they still get the tour: see the branch in WelcomeOverlay.
 *
 * ⚠️ THE PANEL OPENS OVER THIS, IT DOES NOT NAVIGATE AWAY FROM IT. That is
 * already how the overlay behaves (the panel column is z-30, the tour z-20, and
 * the tour dims behind it rather than unmounting), so closing the panel puts
 * them back here with the other card still waiting. Only "Go to chat" and New
 * chat end the welcome.
 *
 * ⚠️ A PLAIN COUNT, NOT A SEVERITY BREAKDOWN. The history route sends
 * `finding_count` and deliberately drops the findings themselves, so the
 * severities are not here to be printed. An earlier version of this file
 * manufactured them — it built a list of fake "important" findings to feed
 * countLine — which would have labelled a critical problem "worth fixing" on the
 * first screen of somebody's new account. The number is the hook and the number
 * is true; the breakdown is one click away in the report that owns it.
 */

/**
 * ⚠️ EQUAL HEIGHT COMES FROM `h-full` ON A GRID, NOT FROM PADDING GUESSED TO
 * MATCH. The two cards carry different sentences, so a flex column sized them to
 * their own content and one always ended up taller than the other. A two-row
 * grid with `items-stretch` makes the taller one set the height and the shorter
 * one fill it, whatever the copy says later.
 *
 * ⚠️ ONE SENTENCE EACH, AND THE COUNT LEFT WITH THE PARAGRAPH. These were three
 * lines and a metadata row, which is a card that has to be read rather than
 * recognised. The count now rides the title as a chip: it is the one number on
 * the card, and it belongs next to the thing it counts.
 */
function ReviewCard({ title, body, count, accent, onOpen }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group relative h-full w-full overflow-hidden rounded-xl border border-slate/15 bg-raised p-5 text-left transition-all hover:-translate-y-px hover:border-slate/30 hover:shadow-sm ${accent.ring}`}
    >
      {/* ⚠️ A WASH, NOT A FILL. The panel read flat and grey because every
          surface on it was the same one colour. This is a soft corner gradient
          in the card's own hue at very low opacity, so the two cards are
          distinguishable at a glance without either becoming a coloured box.
          It brightens on hover, which is the only thing that moves. */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${accent.wash} opacity-70 transition-opacity group-hover:opacity-100`}
      />

      <span className="relative flex h-full flex-col">
        <span className="flex items-start justify-between gap-3">
          <span className="flex items-center gap-2">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${accent.dot}`} />
            <span className="text-[14.5px] font-medium leading-tight text-ink">{title}</span>
          </span>
          <ArrowRightIcon
            className="mt-0.5 h-4 w-4 shrink-0 text-slate transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </span>

        <span className="mt-1.5 pl-3.5 text-[13px] leading-relaxed text-slate">{body}</span>

        {count && (
          <span className={`mt-3 self-start rounded-full px-2 py-0.5 text-[11.5px] font-medium ${accent.chip}`}>
            {count}
          </span>
        )}
      </span>
    </button>
  );
}

/**
 * ⚠️ TWO HUES, ONE FAMILY. Both are the existing theme tokens rather than new
 * colours: plum is the app's own accent and sage already means "this is fine"
 * everywhere else in the reports. Picking anything new here would have added a
 * palette to the first screen of the product to solve a flatness problem that
 * two low-opacity washes solve.
 */
const ACCENTS = {
  page: {
    dot: "bg-plum",
    wash: "from-plum/[0.07] to-transparent",
    chip: "bg-plum/10 text-plum",
    ring: "hover:shadow-plum/5",
  },
  brand: {
    dot: "bg-sage-deep",
    wash: "from-sage-deep/[0.07] to-transparent",
    chip: "bg-sage-deep/10 text-sage-deep",
    ring: "hover:shadow-sage-deep/5",
  },
};

export default function WelcomeReview({ audit, hasBrand, assumeBoth = false, onOpenLanding, onOpenBrandKit }) {
  return (
    <div>
      <h2 className="mb-4 text-[15px] font-semibold text-ink">What Blot found</h2>

      {/* items-stretch is the default on a grid and is the whole reason this is
          a grid: it is what makes both cards the height of the taller one. */}
      <div className="grid gap-3">
        {(audit || assumeBoth) && (
          <ReviewCard
            title="Your landing page"
            body="What Blot read on your page, and what to fix first."
            // ⚠️ NO CHIP UNTIL THE NUMBER IS REAL. On the claim path this card
            // renders before the audit has loaded, and a placeholder count would
            // be a made-up number on the first screen of somebody's account. The
            // chip simply appears a beat later.
            count={
              !audit
                ? null
                : audit.finding_count > 0
                  ? `${audit.finding_count} ${audit.finding_count === 1 ? "fix" : "fixes"}`
                  : "Nothing to fix"
            }
            accent={ACCENTS.page}
            onOpen={onOpenLanding}
          />
        )}

        {(hasBrand || assumeBoth) && (
          <ReviewCard
            title="Your brand kit"
            body="What Blot understood about your business, your voice and your buyer."
            accent={ACCENTS.brand}
            onOpen={onOpenBrandKit}
          />
        )}
      </div>

      <p className="mt-4 text-[12.5px] leading-relaxed text-slate">
        Both stay in the left rail. Nothing here is final, and everything is editable.
      </p>
    </div>
  );
}
