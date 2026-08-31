"use client";

import { useState, useRef, useCallback } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { useClickOutside } from "@/hooks";

/**
 * Generic dropdown component for navigation menus.
 *
 * ⚠️ ITS ONLY CONSUMERS ARE THE LANDING NAV (ContactDropdown, FreeToolsDropdown),
 * which is why the trigger below is styled to match the plain nav links rather
 * than carrying a neutral style of its own. If this is ever used somewhere that
 * is not a nav bar, that is the moment to add a variant, not to quietly change
 * the default and misalign the bar.
 *
 * @param {string} title - Button text
 * @param {Array} items - Array of { label, href, external? }
 * @param {string} className - Optional additional classes for the wrapper
 * @param {boolean} isActive - Whether this dropdown is currently active (for nav glow effect)
 */
export default function Dropdown({ title, items, className = "", isActive = false }) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  const handleClose = useCallback(() => setIsOpen(false), []);
  useClickOutside(dropdownRef, handleClose, isOpen);

  return (
    <div className={`relative ${className}`} ref={dropdownRef}>
      {/* ⚠️ THE TRIGGER MATCHES THE PLAIN NAV LINKS EXACTLY: `text-ink font-medium`
          with no size class, so it inherits the bar's size like they do. It used
          to be `text-sm` with no weight, which put "Contact Us" and "Free AI
          tools" a step smaller and lighter than "Pricing" and "Log in" sitting
          right beside them — a difference nobody could name but everybody could
          see. Both consumers of this component are nav items (see the note above),
          so the fix belongs here rather than in one caller's overrides. */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 text-ink font-medium hover:text-slate transition-colors"
      >
        <span className={isActive ? "text-plum font-semibold" : ""}>{title}</span>
        <ChevronDownIcon className={`w-4 h-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute top-full mt-2 left-0 bg-raised border border-silver/30 rounded-lg shadow-lg py-2 min-w-max z-50">
          {items.map((item) => {
            if (item.comingSoon) {
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-4 px-4 py-2 text-sm text-slate"
                >
                  <span>{item.label}</span>
                  <span className="border border-silver text-slate text-xs px-2 py-0.5 rounded-md whitespace-nowrap">
                    Coming Soon
                  </span>
                </div>
              );
            }

            if (item.inProgress) {
              return (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-4 px-4 py-2 text-sm text-slate"
                >
                  <span>{item.label}</span>
                  <span className="border border-apricot/50 text-apricot text-xs px-2 py-0.5 rounded-md whitespace-nowrap">
                    In Progress
                  </span>
                </div>
              );
            }

            if (item.external) {
              return (
                <Link
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 px-4 py-2 text-sm text-ink hover:text-slate transition-colors"
                  onClick={() => setIsOpen(false)}
                >
                  {item.label}
                </Link>
              );
            }

            if (item.onClick) {
              return (
                <button
                  key={item.label}
                  onClick={() => {
                    item.onClick();
                    setIsOpen(false);
                  }}
                  className="w-full text-left px-4 py-2 text-sm text-ink hover:text-slate transition-colors"
                >
                  {item.label}
                </button>
              );
            }

            return (
              <a
                key={item.label}
                href={item.href}
                className="flex items-center gap-3 px-4 py-2 text-sm text-ink hover:text-slate transition-colors"
                onClick={() => setIsOpen(false)}
              >
                {item.label}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
