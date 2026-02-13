"use client";

import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";
import { Dropdown } from "@/components/ui";
import { NAV_SECTIONS } from "@/data/navigation";
import NavLink from "./NavLink";
import NavDropdown from "./NavDropdown";
import BreadcrumbNavItem from "./BreadcrumbNavItem";
import { getActiveBreadcrumb } from "./utils";
import { useHomeNav } from "@/contexts/HomeNavContext";

export default function PlatformNav() {
  const pathname = usePathname();
  const { goHome } = useHomeNav();
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Check if we're on a sub-page that should show breadcrumb
  const breadcrumb = getActiveBreadcrumb(pathname);

  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        requestAnimationFrame(() => {
          setIsScrolled(window.scrollY > 0);
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Helper to render nav item - either breadcrumb or regular dropdown
  const renderNavSection = (sectionKey) => {
    const section = NAV_SECTIONS[sectionKey];
    const isBreadcrumbSection = breadcrumb?.parent === sectionKey;

    if (isBreadcrumbSection) {
      return (
        <BreadcrumbNavItem
          key={sectionKey}
          parentTitle={breadcrumb.parentTitle}
          childLabel={breadcrumb.childLabel}
          items={breadcrumb.items}
        />
      );
    }

    return (
      <NavDropdown
        key={sectionKey}
        title={section.title}
        items={section.items}
        isActive={pathname.startsWith(`/${sectionKey}`)}
      />
    );
  };

  return (
    <nav
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-200 border-b ${
        isScrolled ? "bg-paper border-slate/20" : "bg-transparent border-transparent"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 py-2.5 flex items-center justify-between">
        {/* Left side: Logo */}
        <Link
          href="/home"
          onClick={(e) => { e.preventDefault(); goHome(); }}
          className="hover:opacity-90 transition-opacity"
        >
          <Image
            src="/logo/wordmark-primary.png"
            alt="Blot"
            width={110}
            height={30}
            priority
            className="h-6 w-auto"
          />
        </Link>

        {/* Center: Nav items */}
        <div className={`hidden md:flex items-center absolute left-1/2 -translate-x-1/2 ${
          breadcrumb ? "gap-4" : "gap-6"
        }`}>
          {breadcrumb?.parent === "home" ? (
            <BreadcrumbNavItem
              parentTitle={breadcrumb.parentTitle}
              childLabel={breadcrumb.childLabel}
              items={breadcrumb.items}
              onParentClick={goHome}
            />
          ) : (
            <NavLink
              href="/home"
              isActive={pathname === "/home" || pathname.startsWith("/home/")}
              onClick={goHome}
            >
              Home
            </NavLink>
          )}
          <NavLink href="/ads/campaign" isActive={pathname.startsWith("/ads/campaign")}>
            Campaigns
          </NavLink>
          {renderNavSection("brand")}
        </div>

        {/* Right side: Settings link */}
        <div className="flex items-center gap-6 h-8">
          <div className="hidden md:block">
            <NavLink href="/settings" isActive={pathname.startsWith("/settings")}>
              Settings
            </NavLink>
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
            <button
              type="button"
              onClick={() => { goHome(); setIsMobileMenuOpen(false); }}
              className="text-sm text-ink hover:text-slate transition-colors text-left"
            >
              Home
            </button>
            <Link
              href="/ads/campaign"
              className="text-sm text-ink hover:text-slate transition-colors"
            >
              Campaigns
            </Link>
            <Dropdown title={NAV_SECTIONS.brand.title} items={NAV_SECTIONS.brand.items} />
          </div>
        </div>
      )}
    </nav>
  );
}
