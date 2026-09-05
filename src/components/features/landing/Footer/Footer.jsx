"use client";

import Image from "next/image";
import Link from "next/link";
import { APPLY_IS_LIVE, APPLY_PATH } from "@/content/apply";

export default function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="py-8 px-6 bg-paper border-t border-silver/30">
      <div className="max-w-7xl mx-auto flex flex-col items-center gap-3">
        {/* Light and dark marks both render; CSS picks. See TopNav. */}
        <Image src="/logo/primary.png" alt="Blot" width={40} height={40} className="logo-light opacity-80" />
        <Image src="/logo/primary_white.png" alt="Blot" width={40} height={40} className="logo-dark opacity-80" />

        <p className="text-sm text-slate">Developed by Blot Studios.</p>

        {/* The giveaway. ⚠️ HIDDEN UNTIL APPLY_IS_LIVE IS FLIPPED — see
            content/apply.js, which is the one switch for the footer link, the
            sitemap entry and the page's noindex together.

            ⚠️ ABOVE THE LEGAL LINKS AND IN THE BODY TEXT SIZE, NOT DOWN IN THE
            xs ROW WITH PRIVACY AND TERMS. Those are links people go looking for;
            this is an offer, and dropped in beside "Your Privacy Choices" it
            reads as boilerplate nobody clicks.

            It is also the only internal link on the site pointing at /apply,
            which is what gets the page crawled at all: it sits in the footer of
            every marketing page (landing, blog, tools), so a crawler that reaches
            any of them finds it. */}
        {APPLY_IS_LIVE && (
          <Link
            href={APPLY_PATH}
            className="mt-1 text-sm text-plum underline-offset-4 transition-colors hover:underline"
          >
            We&apos;ll spend $3,000 a month on ads for one business
          </Link>
        )}

        {/* "Your Privacy Choices" is not a design decision. California, Colorado
            and Connecticut require a standing link to the opt-out for sharing
            personal information with advertising platforms, and running the Meta
            Pixel is that sharing. It has to be reachable from every page, which
            is why it lives here rather than inside the policy alone. */}
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 mt-1">
          <Link
            href="/privacy"
            className="text-xs text-slate hover:text-slate transition-colors"
          >
            Privacy Policy
          </Link>
          <span className="text-slate/30">|</span>
          <Link
            href="/terms"
            className="text-xs text-slate hover:text-slate transition-colors"
          >
            Terms of Service
          </Link>
          <span className="text-slate/30">|</span>
          <Link
            href="/privacy#your-privacy-choices"
            className="text-xs text-slate hover:text-slate transition-colors"
          >
            Your Privacy Choices
          </Link>
        </div>

        <p className="text-xs text-slate">© {currentYear} Blot Studios</p>
      </div>
    </footer>
  );
}
