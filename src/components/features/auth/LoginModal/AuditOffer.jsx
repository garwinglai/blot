"use client";

/**
 * The left half of the signup modal: the reason to finish the form on the right.
 *
 * Signing up is a cost with no return until the user has done onboarding, picked
 * products, and built something. This names a return they get immediately, and
 * it is a return we can actually produce — onboarding already scrapes the site
 * and the brand review step renders the logo, palette, typography and voice it
 * found.
 *
 * ⚠️ TWO LINES IS THE WHOLE PANEL, and it got here by deletion, not by drafting.
 * v1 was ~60 words: a headline, a subhead, and three items each carrying a lead
 * plus a line of explanation. That column ran taller than the entire form beside
 * it and left a void under the Google button. The items went next, then the
 * subhead, and what is left is the headline naming the offer and one sentence
 * naming what the reader gets out of it. Anything added back has to beat the
 * space it costs.
 *
 * ⚠️ THE SENTENCE SAYS THE OUTCOME, NOT THE PROCESS. The headline already says
 * an audit happens; a second line describing the audit again would be the same
 * fact at two sizes. "ad ready" is the thing the reader actually wants to know
 * and cannot answer themselves, so it is what the sentence is built around and
 * it takes the panel's one plum accent — the landing page's rule, where only the
 * differentiating claim is allowed the colour.
 *
 * ⚠️ NO FIELD HERE, on purpose. The landing hero used to carry a URL input and
 * it was removed because a field asks the reader to compose an answer before
 * they have agreed to anything (see StartCta). Putting one back on this side
 * would move that same tax three feet to the left. Onboarding step 1 asks for
 * the website, and it is a better place to ask: they are already in.
 */

export default function AuditOffer() {
  return (
    <div className="flex h-full flex-col justify-center">
      {/* ⚠️ The close-button clearance is on the HEADLINE only, not the panel.
          On a phone the columns stack and the X sits at the top right of the
          whole box, so the headline is the one line it can collide with. Padding
          the panel instead pulled the body copy 40px short of the form fields
          directly beneath it, which read as a column that could not decide where
          its right edge was.

          ⚠️ 28px, down from 34, because the headline is nine words. At 34 it ran
          three lines and stopped reading as a headline. The two numbers move
          together: a shorter string can afford to go back up. */}
      <h2 className="pr-10 text-[24px] font-bold leading-[1.15] tracking-tight text-ink md:pr-0 md:text-[28px]">
        Sign up for a free brand and landing page audit
      </h2>

      <p className="mt-4 text-[15px] leading-relaxed text-slate">
        We&apos;ll tell you if your brand and page are{" "}
        {/* ⚠️ nowrap. At both widths the line broke between "ad" and "ready",
            which splits the panel's one accent across two rows and reads as two
            highlighted words rather than one term. The phrase is short enough
            that forcing it whole only ever costs the line before it. */}
        <span className="whitespace-nowrap font-medium text-plum">ad ready</span>.
      </p>
    </div>
  );
}
