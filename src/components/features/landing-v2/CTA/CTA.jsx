import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import { StartCta } from "../StartCta";

/*
 * The closing ask. A reader who scrolled past the hero to read the FAQ shouldn't
 * have to scroll back up to start, and shouldn't meet a different-shaped CTA
 * when they get here — so this renders the hero's control, not a copy of it.
 *
 * The LABEL differs from the hero's, though the control does not. The hero asks
 * a stranger to create a campaign; this sits under "Is Blot right for you?" at
 * the end of an FAQ, where the honest next step is to find out rather than to
 * commit. Same button, same destination, question it is actually answering.
 */
export default function CTAV2({ onOpenSignup, onOpenContact }) {
  return (
    <div className="flex h-full items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm text-center">
        <p className="text-xl md:text-2xl font-medium text-ink leading-snug mb-6">
          Is Blot right for you?
        </p>
        <div className="flex flex-col items-center gap-3">
          {/* ⚠️ An EXPLICIT label, not HERO_V2.ctaPrimary. That constant is
              shared with the hero and the nav button, so editing it there to
              change this one would silently retitle both. The wording differs on
              purpose: the hero sells the action ("Create a campaign"), and this
              block, which has just asked whether Blot is right for you, sells
              finding out. */}
          <StartCta label="Try it - it's free" onClick={onOpenSignup} fullWidth />
          <button
            onClick={onOpenContact}
            className="w-full px-8 py-3.5 bg-paper text-ink text-base font-medium rounded-md border border-ink/20 transition-all duration-200 hover:border-ink hover:bg-silver/5"
          >
            Ask us anything
          </button>
        </div>
        {/* Interpolated, not literal — this was the one spot in the app that
            hardcoded the grant and would have contradicted every other surface. */}
        <p className="mt-5 text-xs text-slate">
          {SIGNUP_GRANT.toLocaleString()} free credits. No card required.
        </p>
      </div>
    </div>
  );
}
