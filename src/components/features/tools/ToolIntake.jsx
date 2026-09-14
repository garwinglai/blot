"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, Input } from "@/components/ui";
import { TOOL_CATALOG, validEmail, validateWebsite } from "@/lib/tools/intake";
import { signupPath } from "@/lib/auth/signupPath";

/**
 * One form, three tools. Email, website, whatever this tool needs, then Run.
 *
 * Email and website are asked for on all three, including the ones where the
 * website is not obviously needed: Blot reads that page before every
 * analysis, so an ad critique knows what the company sells and a campaign
 * read knows what a conversion is worth to them.
 *
 * Validation is the same functions the server uses. lib/tools/intake is pure
 * for exactly this reason: a stricter browser rule would refuse addresses
 * that work, a looser one hands the visitor a spinner and a failure instead
 * of a sentence telling them what to fix.
 *
 * The button does not say "Run": verification comes first, so the click
 * sends an email rather than starting an analysis.
 *
 * There is one success path, always "check your inbox". Every submission on
 * all three tools sends a link and starts nothing; the analysis only begins
 * when that link is opened. Any shortcut around this must stay behind the
 * same proof, since the emailed link is the only thing that proves the
 * submitter can read the address.
 */
export default function ToolIntake({
  tool,
  children,
  values,
  extraValid = true,
  buildBody,
  /**
   * The URL field means something different on the landing page tool: there
   * it is the page being analyzed, on the other two it is context about the
   * business. Same input, same validation, different question, so the label
   * is a prop rather than three copies of this form.
   */
  websiteLabel = "Your website",
  websitePlaceholder = "acme.com",
}) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [sentTo, setSentTo] = useState(null);
  const [alreadyUsed, setAlreadyUsed] = useState(null);

  const emailError = touched.email && !validEmail(email) ? "That email address doesn't look right." : null;
  const siteError = touched.website ? validateWebsite(website).error || null : null;
  const canSubmit = validEmail(email) && !validateWebsite(website).error && extraValid && !submitting;

  async function submit(e) {
    e.preventDefault();
    setTouched({ email: true, website: true });
    if (!canSubmit) return;

    setSubmitting(true);
    setError(null);
    setAlreadyUsed(null);

    try {
      const body = buildBody({ email: email.trim(), website: website.trim(), values });
      const res = await fetch(`/api/tools/${tool.slug}/start`, {
        method: "POST",
        // A FormData body must NOT carry a Content-Type header we set ourselves:
        // the browser has to add the multipart boundary, and setting it by hand
        // produces a body the server cannot parse.
        ...(body instanceof FormData
          ? { body }
          : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        if (data.alreadyUsed) setAlreadyUsed({ message: data.error, toolsUsed: data.toolsUsed || [] });
        else setError(data.error || "Something went wrong. Try again in a moment.");
        return;
      }
      setSentTo(data.email || email.trim());
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Sent. The only thing left to do is go and click the link. ──
  if (sentTo) {
    return (
      <div className="rounded-xl border border-silver bg-raised p-6 sm:p-8">
        <h2 className="text-xl font-semibold text-ink">Check your inbox</h2>
        <p className="mt-3 text-slate leading-relaxed">
          We sent a link to <span className="text-ink font-medium">{sentTo}</span>. Clicking it is what
          starts the analysis, so nothing has run yet. It takes about a minute once you do.
        </p>
        <p className="mt-3 text-sm text-slate">
          Nothing there in a couple of minutes? Check spam, then{" "}
          {/* No resend button, deliberately: a resend can only find the run
              by email address, which is the one lookup the store forbids,
              since a public endpoint that mails an address on request is a
              way to mail a stranger repeatedly. Submitting again does the
              same job, since a pending run has spent nothing. */}
          <button
            type="button"
            onClick={() => setSentTo(null)}
            className="text-ink underline underline-offset-2 hover:text-slate"
          >
            fill this in again
          </button>{" "}
          and we&apos;ll send a fresh one. You haven&apos;t used up your free run.
        </p>
      </div>
    );
  }

  // ── Already spent on this tool. Offer the other two rather than a dead end. ──
  if (alreadyUsed) {
    const remaining = TOOL_CATALOG.filter((t) => !alreadyUsed.toolsUsed.includes(t.key));
    return (
      <div className="rounded-xl border border-silver bg-raised p-6 sm:p-8">
        <h2 className="text-xl font-semibold text-ink">You&apos;ve already used this one</h2>
        <p className="mt-3 text-slate leading-relaxed">{alreadyUsed.message}</p>

        {remaining.length > 0 ? (
          <>
            <p className="mt-5 text-sm font-medium text-ink">Still free on this address:</p>
            <div className="mt-3 flex flex-col gap-2">
              {remaining.map((t) => (
                <Link
                  key={t.slug}
                  href={`/tools/${t.slug}`}
                  className="rounded-lg border border-silver px-4 py-3 transition-colors hover:border-slate"
                >
                  <span className="block font-medium text-ink">{t.name}</span>
                  <span className="mt-0.5 block text-sm text-slate">{t.blurb}</span>
                </Link>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-5 text-slate">
            That&apos;s all three. If you want this run continuously rather than once,{" "}
            <Link href={signupPath()} className="text-ink underline underline-offset-2">
              that is what Blot does
            </Link>
            .
          </p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="rounded-xl border border-silver bg-raised p-6 sm:p-8">
      <div className="flex flex-col gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Input
            label="Your email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@yourbusiness.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, email: true }))}
            error={emailError}
          />
          <Input
            label={websiteLabel}
            inputMode="url"
            autoComplete="url"
            placeholder={websitePlaceholder}
            value={website}
            onChange={(e) => setWebsite(e.target.value)}
            onBlur={() => setTouched((t) => ({ ...t, website: true }))}
            error={siteError}
          />
        </div>
        {children}

        {error && <p className="text-sm text-apricot">{error}</p>}

        <div>
          <Button type="submit" size="lg" disabled={!canSubmit} loading={submitting}>
            {tool.cta}
          </Button>
          {/* The button reads "Read my page" but what arrives is an email, so
              a visitor not told that reads the inbox screen as a failure. */}
          <p className="mt-3 text-xs text-slate">We&apos;ll email you a link to start it.</p>
        </div>
      </div>
    </form>
  );
}
