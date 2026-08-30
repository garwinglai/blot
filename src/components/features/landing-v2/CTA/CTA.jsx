import { SIGNUP_GRANT } from "@/lib/billing/creditConfig";
import { StartCta } from "../StartCta";

/*
 * The closing ask. A reader who scrolled past the hero to read the FAQ shouldn't
 * have to scroll back up to start, and shouldn't meet a different-shaped CTA
 * when they get here — so this renders the hero's control, not a copy of it.
 *
 * The label MATCHES the hero's now. It used to differ on purpose — the hero
 * asked a stranger to create a campaign, and this, sitting under "Is Blot right
 * for you?" at the end of an FAQ, asked them to find out instead. Every signup
 * control on the page says the same thing today, so the reader who scrolled the
 * whole page is answered by the same button they scrolled past.
 */
export default function CTAV2({ onOpenSignup, onOpenContact }) {
  return (
    <div className="flex h-full items-center justify-center px-6 py-10">
      <div className="w-full max-w-sm text-center">
        {/* ⚠️ IT STATES THE OFFER, IT NO LONGER ASKS A QUESTION. "Is Blot right
            for you?" put the doubt back in the reader's head at the exact moment
            they had finished reading the answers to it — a rhetorical question
            at the bottom of an FAQ invites one more objection rather than an
            action. This names what the button below does.

            ⚠️ IT MUST AGREE WITH PRICING_V2.subhead, one section down, which
            also says 7 days. Both are downstream of REFUND_WINDOW_DAYS = 7 in
            billing/refundPolicy, and both are still promises Stripe does not
            keep yet: what exists is a 7-day refund window and a credit grant,
            not a trialing subscription. */}
        <p className="text-xl md:text-2xl font-medium text-ink leading-snug mb-6">
          Try free for 7 days
        </p>
        <div className="flex flex-col items-center gap-3">
          {/* ⚠️ Still an EXPLICIT label rather than HERO_V2.ctaPrimary, even
              though it is now the same string. Keeping it literal keeps the
              option of this block asking a different question again — the FAQ is
              the one place on the page where "find out" beats "start" — without
              having to unpick a shared constant to get it back.

              The cost of that is drift, so: ⚠️ this string, HERO_V2.ctaPrimary
              and PRICING_V2.cta are three copies of one label. Change them
              together. */}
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
        {/* Interpolated, not literal — this was the one spot in the app that
            hardcoded the grant and would have contradicted every other surface. */}
        <p className="mt-5 text-xs text-slate">
          {SIGNUP_GRANT.toLocaleString()} free credits. No card required.
        </p>
      </div>
    </div>
  );
}
