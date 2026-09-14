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
 * ⚠️ The website field is type="text", not type="url": native HTML5 url
 * validation requires a scheme, so `<input type="url">` silently blocks
 * "acme.com" with a browser tooltip before the submit handler runs, while the
 * server (normalizeWebUrl prepends https://) accepts a bare domain fine.
 * inputMode keeps the phone keyboard.
 *
 * ⚠️ Validation uses the same definition the API does — isWebUrl/normalizeWebUrl
 * live in lib/utils/webUrl so both sides import them. A stricter rule here
 * tells someone their working address is invalid; a looser one hands them a
 * spinner and a failure instead of a sentence.
 *
 * The fields prefill from the lead: someone correcting their address, or
 * resuming a half-finished session, must never find their own answers missing.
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
   * ⚠️ The whole point of asking for the website first: everything the read
   * needs is on screen the moment they leave this field, so it starts here,
   * while they type their email, instead of after the click. By the time they
   * submit, /identify has an answer waiting on the row. See the route.
   *
   * ⚠️ Fire and forget, and the failure path is "nothing happens". No state, no
   * error, no spinner: a warm that doesn't land just means the click pays for
   * the page the way it always did. The button must never wait on this.
   *
   * ⚠️ On blur, not on every keystroke: a debounce would fire at "acme.co" on
   * the way to "acme.com" — a real address, a real Firecrawl page, and the
   * wrong business.
   *
   * The ref is what stops clicking back into the field and out again from
   * asking twice for the same address; the route holds the same guard for the
   * case where the two requests race.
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
      {/* ⚠️ No subheader: the two labelled fields say what's being asked for
          and the button says what happens next. A claim about what Blot reads
          belongs after the analysis where it can be checked, not before it as
          a promise. */}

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
          {/* ⚠️ The spinner matters more here than on most buttons: this hop can
              take ten seconds against a slow site, on the first screen a
              stranger has ever seen, with nothing else on it moving. Changed
              text alone reads as a button that fired once and stopped. Ring
              colours come from the prop rather than className — see
              LoadingSpinner. */}
          {busy && <LoadingSpinner size="xs" colorClass="border-paper/30 border-t-paper" />}
          {/* ⚠️ "Looking for", not "Reading": this button only covers the hop
              that finds the site and identifies the business. The actual read
              happens later, on the split screen, where the checklist narrates it. */}
          {busy ? "Looking for your site" : "Analyze my brand"}
        </button>
      </form>

      {/* ⚠️ Unconditional, unlike the two notices below, which appear only after
          a submit discovers an account. The person who needs this link hasn't
          submitted anything: they clicked "Start for free" meaning "log in".

          ⚠️ Opens the modal rather than linking to "/?login=1" like the notices
          below do. Those two already know the reader has an account, so sending
          them to the landing page costs nothing; this one is a guess about a
          stranger mid-form, and a navigation would throw away whatever they had
          typed. Log-in is a modal everywhere else on the site for the same
          reason — see useAuthGate. */}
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

      {/* ⚠️ A known address is not an error, it's a different door: they get
          told plainly and pointed at log-in, with the address carried over,
          rather than being walked through a sign-up form that will reject it. */}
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

      {/* ⚠️ One website, one account: no "continue anyway" here, deliberately.
          The two exits are the two things the reader can actually be — the
          owner, who logs in, or someone who thinks a stranger claimed their
          site, who talks to a human.

          ⚠️ The log-in link carries no email. The address they typed is the one
          just confirmed has no account, so prefilling it would hand them a
          login that can't succeed. We don't know whose account this is, and
          deliberately don't say — see websiteHasAccount. */}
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
