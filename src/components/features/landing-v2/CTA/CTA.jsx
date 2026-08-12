import { HERO_V2 } from "@/content/landing-v2";
import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import { UrlCta } from "../UrlCta";

/*
 * The closing ask, and it's the same ask the hero opens with: hand over your
 * website. A reader who scrolled past the hero to read the FAQ shouldn't have to
 * scroll back up to start, and shouldn't meet a different-shaped CTA when they
 * get here — so this renders the hero's control, not a copy of it.
 *
 * max-w-sm, not max-w-xs: the URL field and its button share one row, and at
 * 320px the placeholder truncates mid-word.
 */
export default function CTAV2({ onOpenSignup, onOpenContact }) {
  return (
    <div className="flex h-full items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm text-center">
        <p className="text-xl md:text-2xl font-medium text-ink leading-snug mb-6">
          Stop guessing. Start scaling.
        </p>
        <div className="flex flex-col items-center gap-3">
          <UrlCta
            placeholder={HERO_V2.urlPlaceholder}
            cta={HERO_V2.ctaPrimary}
            onOpenSignup={onOpenSignup}
          />
          <button
            onClick={onOpenContact}
            className="w-full px-8 py-3.5 bg-paper text-ink text-base font-medium rounded-full border border-ink/20 transition-all duration-200 hover:border-ink hover:bg-silver/5"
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
