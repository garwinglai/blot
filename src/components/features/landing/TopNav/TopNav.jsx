"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui";
import { Bars3Icon, XMarkIcon, ArrowRightIcon } from "@heroicons/react/24/outline";
import ContactDropdown from "./ContactDropdown";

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

export default function TopNav({ onOpenSignup, onOpenContact, onOpenPricing }) {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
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
          <Image
            src="/logo/wordmark-primary.png"
            alt="Blot"
            width={110}
            height={34}
            priority
            className="h-8 w-auto"
          />
        </Link>

        {/* Right side: Dropdowns + Get Started */}
        <div className="flex items-center gap-6">
          <div className="hidden md:flex items-center gap-6">
            <PricingNav onOpenPricing={onOpenPricing} />
            <ContactNav onOpenContact={onOpenContact} />
          </div>

          {/* Desktop only. On mobile this sat inches above the hero's own CTA,
              so the fold opened on two competing asks and the bar carried a
              button, a hamburger and the wordmark across ~340px. Wrapped in a
              div rather than given `hidden md:inline-flex` — the Button base
              class already sets a display, and letting two display utilities
              fight is decided by stylesheet order, not by the order written. */}
          <div className="hidden md:block">
            <Button
              variant="secondary"
              size="md"
              onClick={onOpenSignup}
              className="gap-2 font-semibold shadow-sm"
            >
              Try for FREE
              <ArrowRightIcon className="w-4 h-4" />
            </Button>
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
            <PricingNav onOpenPricing={onOpenPricing} />
            <ContactNav onOpenContact={onOpenContact} />
          </div>
        </div>
      )}
    </nav>
  );
}
