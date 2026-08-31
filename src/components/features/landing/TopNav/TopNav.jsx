"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";
import { HERO_V2 } from "@/content/landing-v2";
import { TOOL_CATALOG } from "@/lib/tools/intake";
import { StartCta } from "@/components/features/landing-v2/StartCta";
import ContactDropdown from "./ContactDropdown";
import FreeToolsDropdown from "./FreeToolsDropdown";

function ContactNav({ onOpenContact }) {
  if (onOpenContact) {
    return (
      <button
        onClick={onOpenContact}
        className="text-ink font-medium hover:text-slate transition-colors"
      >
        Contact us
      </button>
    );
  }
  return <ContactDropdown />;
}

/**
 * Sign-in for people who already have an account.
 *
 * ⚠️ IT SITS BETWEEN "Contact us" AND THE CTA, WHICH IS WHERE THE TWO ASKS
 * BELONG TOGETHER. Log in and Start for free are the same decision seen from
 * two sides — do you have an account or not — so putting them adjacent lets a
 * returning visitor find theirs without reading the whole bar.
 *
 * ⚠️ IT IS TEXT, NOT A SECOND BUTTON. The CTA beside it is the page's one ask
 * and the only filled control in the bar. Giving Log in the same treatment would
 * put two buttons of equal weight next to each other and make a returning user's
 * housekeeping look as important as the conversion.
 */
function LoginNav({ onOpenLogin }) {
  if (!onOpenLogin) return null;
  return (
    <button
      onClick={onOpenLogin}
      className="text-ink font-medium hover:text-slate transition-colors"
    >
      Log in
    </button>
  );
}

function PricingNav({ onOpenPricing }) {
  if (!onOpenPricing) return null;
  return (
    <button
      onClick={onOpenPricing}
      className="text-ink font-medium hover:text-slate transition-colors"
    >
      Pricing
    </button>
  );
}

export default function TopNav({ onOpenSignup, onOpenLogin, onOpenContact, onOpenPricing }) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isPastHero, setIsPastHero] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // The nav CTA waits for the hero to leave. While the fold is on screen the
  // hero's own button is the ask, and a second copy of it in the bar is the same
  // sentence twice. Once the hero is gone the ask has nowhere else to live, so
  // the bar takes it over.
  //
  // Observed, not measured off scrollY: the hero is min-h-screen at lg but taller
  // than the viewport between md and lg, so any innerHeight threshold fires early
  // on exactly the widths where the bar is visible. isIntersecting answers the
  // real question — is any of the hero still on screen — at every width.
  //
  // Surfaces with no hero (the blog) get the button from the first frame; there
  // is nothing to scroll past, so there is nothing to wait for.
  useEffect(() => {
    const hero = document.getElementById("hero");
    if (!hero) {
      setIsPastHero(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsPastHero(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-200 border-b ${
        isScrolled ? "bg-paper border-slate/20" : "bg-transparent border-transparent"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 py-2.5 flex items-center justify-between">
        {/* Left side: Logo */}
        <Link href="/" className="hover:opacity-90 transition-opacity">
          {/* ⚠️ h-6 ON PHONES, h-8 FROM md. 32px is a desktop wordmark: on a
              390px bar it took a fifth of the width and sat heavier than the
              nav links beside it, which is a logo competing with the page
              rather than labelling it.

              Both wordmarks ship; `.logo-light` / `.logo-dark` in globals.css
              shows the right one off the `.dark` class, which the landing route
              sets before first paint. Same pattern as the platform's
              SidebarLogo — a CSS swap rather than a JS one, so the mark is
              never briefly the wrong colour on load.

              ⚠️ TopNav is shared with /blog, which is NOT forced dark. That is
              exactly why this is a swap and not a straight change of `src` to
              the cream wordmark: the blog keeps the ink one. */}
          <Image
            src="/logo/wordmark-primary.png"
            alt="Blot"
            width={110}
            height={34}
            priority
            className="logo-light h-6 w-auto md:h-8"
          />
          <Image
            src="/logo/wordmark-secondary.png"
            alt="Blot"
            width={110}
            height={34}
            priority
            className="logo-dark h-6 w-auto md:h-8"
          />
        </Link>

        {/* Right side: Dropdowns + Get Started */}
        {/* gap-2 on a phone, gap-6 from md. The bar now carries a wordmark,
            a CTA and a hamburger across ~312px of usable width at 360, and a
            24px gutter between the last two spends room the button needs. */}
        <div className="flex items-center gap-2 md:gap-6">
          {/* ⚠️ FREE TOOLS SITS FIRST, LEFT OF PRICING, AND THE ORDER IS THE
              ARGUMENT. A stranger who has not decided Blot is worth anything is
              not shopping for a price yet; they are looking for proof it can
              think. Putting the thing that costs nothing before the thing that
              costs money is the order the visit actually happens in. */}
          <div className="hidden md:flex items-center gap-6">
            <FreeToolsDropdown />
            <PricingNav onOpenPricing={onOpenPricing} />
            <ContactNav onOpenContact={onOpenContact} />
            <LoginNav onOpenLogin={onOpenLogin} />
          </div>

          {/* ⚠️ ON MOBILE TOO NOW, and the objection that kept it off is dead.
              It used to be desktop-only because on a phone it "sat inches above
              the hero's own CTA", opening the fold on two competing asks. That
              was written before this button waited for the hero to leave: it is
              gated on `isPastHero`, so the two can no longer be on screen at the
              same time on any width. The hero's ask scrolls away and the bar
              picks it up, which is the whole point on a phone — that is the
              width where the fold's button is furthest gone by the time anyone
              decides.

              Wrapped in a div rather than given a display utility on StartCta
              itself — StartCta already sets one, and letting two display
              utilities fight is decided by stylesheet order, not by the order
              written.

              This IS the hero's button, not a nav-sized imitation of it. It used
              to be a `Button variant="secondary"` reading "Try for FREE", which
              asked for something different from what the page's own button asked
              for one screen below, in a different weight and size. Rendering the
              same component means the label, the font and the shape cannot
              drift. `compact` tightens the padding only, so the bar stays a bar
              and everything else still matches the hero exactly.

              It arrives by max-width, not by sliding a full-width button under
              an overflow clip, because the width IS the animation: at 0 the bar
              is just links and the nav reads as finished, and as it opens it
              pushes Pricing and Contact us leftward ahead of it. A translate
              would have had to reserve the button's 230px from the first paint,
              so the fold would have opened on a nav with a hole in it. */}
          <div
            className={`flex overflow-hidden transition-[max-width,opacity] duration-500 ease-out motion-reduce:transition-none ${
              isPastHero
                ? "max-w-[24rem] opacity-100"
                : "pointer-events-none max-w-0 opacity-0"
            }`}
          >
            <div className="shrink-0 whitespace-nowrap">
              <StartCta label={HERO_V2.ctaPrimary} onClick={onOpenSignup} compact />
            </div>
          </div>

          <button
            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            className="md:hidden p-2 text-ink hover:text-slate transition-colors"
            aria-label="Toggle menu"
          >
            {isMobileMenuOpen ? (
              <XMarkIcon className="w-6 h-6" />
            ) : (
              <Bars3Icon className="w-6 h-6" />
            )}
          </button>
        </div>
      </div>

      {/* Mobile Menu */}
      {isMobileMenuOpen && (
        <div className="md:hidden border-t border-silver/30 bg-paper">
          <div className="max-w-7xl mx-auto px-6 py-4 flex flex-col gap-4">
            {/* ⚠️ THE TOOLS ARE LISTED FLAT HERE, NOT PUT BEHIND A SECOND TAP.
                The menu is already open — nesting a dropdown inside a dropdown
                hides three links behind a disclosure the user has to guess is
                there, and on a phone that is the difference between finding them
                and not. */}
            <div className="flex flex-col gap-3">
              <span className="text-xs uppercase tracking-wide text-slate">Free AI tools</span>
              {TOOL_CATALOG.map((tool) => (
                <Link
                  key={tool.slug}
                  href={`/tools/${tool.slug}`}
                  className="text-ink font-medium hover:text-slate transition-colors"
                  onClick={() => setIsMobileMenuOpen(false)}
                >
                  {tool.name}
                </Link>
              ))}
            </div>
            <PricingNav onOpenPricing={onOpenPricing} />
            <ContactNav onOpenContact={onOpenContact} />
            <LoginNav onOpenLogin={onOpenLogin} />
          </div>
        </div>
      )}
    </nav>
  );
}
