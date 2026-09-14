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
 * ⚠️ It sits between "Contact us" and the CTA, where the two asks belong
 * together: Log in and Start for free are the same decision seen from two
 * sides, so putting them adjacent lets a returning visitor find theirs without
 * reading the whole bar.
 *
 * ⚠️ Text, not a second button. The CTA beside it is the page's one ask and the
 * only filled control in the bar; giving Log in the same treatment would make a
 * returning user's housekeeping look as important as the conversion.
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
          {/* ⚠️ h-6 on phones, h-8 from md: a 32px desktop wordmark on a 390px
              bar sat heavier than the nav links beside it.

              Both wordmarks ship; `.logo-light` / `.logo-dark` in globals.css
              shows the right one off the `.dark` class, which the landing route
              sets before first paint — a CSS swap rather than a JS one, so the
              mark is never briefly the wrong colour on load.

              ⚠️ TopNav is shared with /blog, which is not forced dark, so this
              has to be a swap rather than a straight change of `src`: the blog
              keeps the ink wordmark. */}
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
          {/* ⚠️ Free tools sits first, left of Pricing: a stranger who hasn't
              decided Blot is worth anything isn't shopping for a price yet,
              they're looking for proof it can think. */}
          <div className="hidden md:flex items-center gap-6">
            <FreeToolsDropdown />
            <PricingNav onOpenPricing={onOpenPricing} />
            <ContactNav onOpenContact={onOpenContact} />
            <LoginNav onOpenLogin={onOpenLogin} />
          </div>

          {/* ⚠️ Shows on mobile too: it's gated on `isPastHero`, so this and the
              hero's own CTA can never be on screen at the same time on any
              width. The hero's ask scrolls away and the bar picks it up.

              Wrapped in a div rather than given a display utility on StartCta
              itself, since StartCta already sets one and two display utilities
              fighting is decided by stylesheet order, not by the order written.

              This is the hero's button, not a nav-sized imitation of it, so the
              label, font and shape can't drift from it. `compact` tightens the
              padding only.

              ⚠️ Arrives by max-width, not by sliding a full-width button under an
              overflow clip: at 0 the bar is just links and the nav reads as
              finished, and as it opens it pushes Pricing and Contact us
              leftward ahead of it. A translate would have to reserve the
              button's 230px from first paint, opening the fold on a nav with a
              hole in it. */}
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
            {/* ⚠️ Tools list flat here, not behind a second tap: the menu is
                already open, so nesting a dropdown inside a dropdown hides
                three links behind a disclosure the user has to guess is
                there. */}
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
