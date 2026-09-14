import { StartCta } from "../StartCta";

/*
 * The closing ask. A reader who scrolled past the hero to read the FAQ shouldn't
 * have to scroll back up to start, and shouldn't meet a different-shaped CTA
 * when they get here — so this renders the hero's control, not a copy of it.
 */
export default function CTAV2({ onOpenSignup, onOpenContact }) {
  return (
    <div className="flex h-full items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm text-center">
        {/* States the offer rather than asking a question, since a rhetorical
            question at the bottom of an FAQ invites one more objection instead
            of an action.

            ⚠️ Must agree with PRICING_V2.subhead, one section down, which also
            says 7 days. trial.js owns the clock, trial_grants records who has
            had one, and spendGate turns it into a paywall on day eight. */}
        <p className="text-xl md:text-2xl font-medium text-ink leading-snug mb-6">
          Try free for 7 days
        </p>
        <div className="flex flex-col items-center gap-3">
          {/* ⚠️ An explicit label, not HERO_V2.ctaPrimary, even though it is
              currently the same string. This, HERO_V2.ctaPrimary and
              PRICING_V2.cta are three copies of one label. Change them together. */}
          <StartCta
            label="Start for free"
            onClick={onOpenSignup}
            fullWidth
          />
          <button
            onClick={onOpenContact}
            className="w-full px-8 py-3.5 bg-paper text-ink text-base font-medium rounded-md border border-ink/20 transition-all duration-200 hover:border-ink hover:bg-silver/5"
          >
            Ask us anything
          </button>
        </div>
        {/* No third line under the heading and button on purpose. The offer is
            those two; a footnote under them is looking for something to say. */}
      </div>
    </div>
  );
}
