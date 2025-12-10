"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";
import SocialsDropdown from "./SocialsDropdown";
import ContactDropdown from "./ContactDropdown";

export default function TopNav({ onOpenWaitlist, onOpenLogin }) {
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

        {/* Right side: Dropdowns + Join Waitlist */}
        <div className="flex items-center gap-6">
          <div className="hidden md:flex items-center gap-6">
            <SocialsDropdown />
            <ContactDropdown />
            <button
              onClick={onOpenLogin}
              className="text-sm text-ink hover:text-slate transition-colors"
            >
              Login
            </button>
          </div>

          <Button variant="secondary" size="sm" onClick={onOpenWaitlist}>
            Join Waitlist
          </Button>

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
            <SocialsDropdown />
            <ContactDropdown />
            <button
              onClick={() => {
                onOpenLogin();
                setIsMobileMenuOpen(false);
              }}
              className="text-sm text-ink hover:text-slate transition-colors text-left"
            >
              Login
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
