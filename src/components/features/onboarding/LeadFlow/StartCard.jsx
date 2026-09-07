"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Input, LoadingSpinner } from "@/components/ui";
import { hostOf, isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import WebsiteClaimModal from "./WebsiteClaimModal";

/**
 * Step one, and the only form in the flow.
 *
 * ⚠️ THE WEBSITE FIELD IS type="text", NOT type="url", AND THAT IS THE WHOLE
 * REASON BARE DOMAINS WORK. Native HTML5 url validation requires a scheme, so
 * inside a form `<input type="url">` silently blocks "acme.com" with a browser
 * tooltip before the submit handler ever runs. The server has always accepted a
 * bare domain — normalizeWebUrl prepends https:// — so the input was refusing
 * addresses the API was happy with. inputMode keeps the phone keyboard.
 *
 * ⚠️ VALIDATION USES THE SAME DEFINITION THE API DOES — isWebUrl/normalizeWebUrl
 * live in lib/utils/webUrl precisely so both sides can import them. A stricter
 * rule here tells someone their working address is invalid; a looser one hands
 * them a spinner and a failure instead of a sentence.
 *
 * ⚠️ THE FIELDS PREFILL FROM THE LEAD. Someone who corrects their address, or
 * comes back to a half-finished session, must never find their own answers
 * missing — an empty form is indistinguishable from work that was thrown away.
 */
export default function StartCard({
  onSubmit, onLogin, busy, error, initialEmail, initialSite, existingAccount, existingWebsite,
}) {
  const [email, setEmail] = useState(initialEmail || "");
  const [site, setSite] = useState(initialSite || "");
  const [touched, setTouched] = useState(false);
  const [claimOpen, setClaimOpen] = useState(false);

  const normalized = normalizeWebUrl(site.trim());
  const siteOk = isWebUrl(normalized);
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const handleSubmit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (!emailOk || !siteOk || busy) return;
    onSubmit({ email: email.trim().toLowerCase(), websiteUrl: normalized });
  };

  /**
   * ⚠️ THE WHOLE POINT OF ASKING FOR THE WEBSITE FIRST. Reading their site is the
   * ten seconds this form ends in, and everything that read needs is on screen
   * the moment they leave this field — so it starts here, while they type their
   * email, instead of after the click. By the time they submit, /identify has an
   * answer waiting on the row and returns in a round trip. See the route.
   *
   * ⚠️ FIRE AND FORGET, AND THE FAILURE PATH IS "NOTHING HAPPENS". No state, no
   * error, no spinner: a warm that does not land just means the click pays for
   * the page the way it always did. The button must never wait on this.
   *
   * ⚠️ ON BLUR, NOT ON EVERY KEYSTROKE. A debounce would fire at "acme.co" on the
   * way to "acme.com" — a real address, a real Firecrawl page, and the wrong
   * business. Leaving the field is the first moment the visitor has told us they
   * are done typing it.
   *
   * The ref is what stops clicking back into the field and out again from asking
   * twice for the same address; the route holds the same guard for the case where
   * the two requests race.
   */
  const warmedRef = useRef(null);
  const warmSite = () => {
    if (!siteOk || busy || warmedRef.current === normalized) return;
    warmedRef.current = normalized;
    fetch("/api/onboarding/prefetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ websiteUrl: normalized }),
    }).catch(() => {});
  };

  return (
    <div className="w-full max-w-md">
      <Image
        src="/logo/wordmark-secondary.png"
        alt="Blot"
        width={110}
        height={34}
        priority
        className="h-7 w-auto"
      />

      <h1 className="mt-8 text-[28px] font-bold leading-tight tracking-tight text-ink">
        Let&apos;s audit your brand and see if it&apos;s ready for Meta ads
      </h1>
      {/* ⚠️ NO SUBHEADER. The list of what Blot judges lived here and was cut —
          the two labelled fields say what is being asked for, and the button
          says what happens next. Anything more is explaining a form that does
          not need explaining. If a claim about what Blot reads is ever wanted
          again, it belongs after the analysis where it can be checked, not
          before it as a promise. */}

      <form onSubmit={handleSubmit} className="mt-8 space-y-4">
        <Input
          label="Your website"
          // See the header: type="url" would refuse a bare domain in the browser.
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="yourstore.com"
          value={site}
          onChange={(e) => setSite(e.target.value)}
          onBlur={warmSite}
          disabled={busy}
          autoFocus
          autoComplete="url"
          invalid={touched && !siteOk}
        />
        <Input
          label="Your email"
          type="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={busy}
          autoComplete="email"
          invalid={touched && !emailOk}
        />

        <button
          type="submit"
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {/* ⚠️ THE SPINNER MATTERS MORE HERE THAN ON MOST BUTTONS. This hop can
              take ten seconds against a slow site, on the first screen a stranger
              has ever seen, with nothing else on it moving. Changed text alone
              reads as a button that fired once and stopped. Ring colours come
              from the prop rather than className — see LoadingSpinner. */}
          {busy && <LoadingSpinner size="xs" colorClass="border-paper/30 border-t-paper" />}
          {/* ⚠️ "Looking for", NOT "Reading". This button only covers the hop
              that FINDS the site and identifies the business — the actual read
              happens later, on the split screen, where the checklist narrates
              it. Saying "reading" here promised work that had not started, and
              then the next screen said it again. */}
          {busy ? "Looking for your site" : "Analyze my brand"}
        </button>
      </form>

      {/* ⚠️ UNCONDITIONAL, UNLIKE THE TWO NOTICES BELOW. Those appear only once
          we have discovered an account, which is after a submit — and the person
          who needs this has not submitted anything: they clicked "Start for
          free" meaning "log in" and are now looking at a form asking for a
          website they set up months ago. The only moment it helps is before they
          fill anything in.

          ⚠️ IT OPENS THE MODAL RATHER THAN LINKING TO "/?login=1" LIKE THE
          NOTICES BELOW DO. Those two already know the reader has an account, so
          sending them to the landing page costs nothing. This one is a guess
          about a stranger mid-form, and a navigation would throw away whatever
          they had typed to act on it. Log-in is a modal everywhere else on the
          site for the same reason — see useAuthGate. */}
      <p className="mt-5 text-center text-sm text-slate">
        Have an account?{" "}
        <button
          type="button"
          onClick={onLogin}
          className="font-medium text-ink underline underline-offset-2 hover:opacity-80"
        >
          Log in instead
        </button>
      </p>

      {/* ⚠️ A KNOWN ADDRESS IS NOT AN ERROR, IT IS A DIFFERENT DOOR. Walking a
          returning customer through an onboarding they finished months ago, and
          ending it at a sign-up form that will reject their address, is the
          worst version of this page. They get told plainly and pointed at
          log-in, with the address carried over. */}
      {existingAccount ? (
        <div className="mt-4 rounded-md border border-silver/40 bg-raised p-4">
          <p className="text-sm text-ink">You already have a Blot account.</p>
          <p className="mt-1 text-[13px] leading-relaxed text-slate">
            {existingAccount.provider === "google"
              ? "Sign in with Google to pick up where you left off."
              : "Log in and your brand kit is waiting for you."}
          </p>
          <Link
            href={`/?login=1&email=${encodeURIComponent(existingAccount.email || "")}`}
            className="mt-3 inline-block rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90"
          >
            Log in instead
          </Link>
        </div>
      ) : null}

      {/* ⚠️ ONE WEBSITE, ONE ACCOUNT — THERE IS NO "CONTINUE ANYWAY" HERE AND
          THAT IS DELIBERATE (owner's call, 2026-08-31). The two exits are the
          two things the reader can actually be: the owner, who logs in, or
          someone who thinks a stranger claimed their site, who talks to a human.

          ⚠️ THE LOG-IN LINK CARRIES NO EMAIL. The address they typed is the one
          we just confirmed has NO account, so prefilling it would hand them a
          login that cannot succeed. We do not know whose account this is, and
          deliberately do not say — see websiteHasAccount. */}
      {existingWebsite ? (
        <div className="mt-4 rounded-md border border-silver/40 bg-raised p-4">
          <p className="text-sm text-ink">
            {hostOf(existingWebsite.websiteUrl)} is already set up on a Blot account.
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-slate">
            If that account is yours, log in. If you think someone else set it up for your
            website, let us know and we will look into it.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link
              href="/?login=1"
              className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90"
            >
              Log in
            </Link>
            <button
              type="button"
              onClick={() => setClaimOpen(true)}
              className="rounded-md border border-silver/40 px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-paper"
            >
              Contact us
            </button>
          </div>
        </div>
      ) : null}

      {existingWebsite ? (
        <WebsiteClaimModal
          isOpen={claimOpen}
          onClose={() => setClaimOpen(false)}
          email={existingWebsite.email}
          websiteUrl={existingWebsite.websiteUrl}
        />
      ) : null}

      {error && <p className="mt-4 text-sm text-apricot">{error}</p>}
    </div>
  );
}
