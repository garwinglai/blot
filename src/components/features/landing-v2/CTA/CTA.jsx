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
            also says 7 days. The trial is REAL as of 2026-08-31 — trial.js owns
            the clock, trial_grants records who has had one, and spendGate turns
            it into a paywall on day eight. The old warning here said Stripe did
            not keep this promise; it does now, ours does. */}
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
        {/* ⚠️ THE WHOLE LINE CAME OUT 2026-09-06, and both halves went for
            their own reason.

            The credit number went first: it read "1,300 free credits", which is
            true and useless — it asks the reader to price a unit they have never
            seen in order to judge an offer whose actual shape is a week. The
            trial is the offer; the credits are the fuse behind it, and a fuse is
            not a headline.

            "No card required" replaced it and has now gone the same way, here
            and in the hero and the refund FAQ, which were the only three places
            the page made the claim. Signup still takes no card, so it was true;
            it was removed because card-required is the likely next move and this
            block already says "Try free for 7 days" two lines up. A footnote
            restating the heading with an extra promise attached was buying a
            small conversion lift against a sentence the page would later have to
            walk back.

            ⚠️ NOTHING REPLACES IT. The offer is the heading and the button; a
            third line under them is a footnote looking for something to say. */}
      </div>
    </div>
  );
}
