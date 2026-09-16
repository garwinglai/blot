"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "@/hooks";
import AdAccountMenu from "./AdAccountMenu";

/**
 * Which Meta ad account the Campaigns panel is looking at. It sits on the title's line,
 * right after "Campaigns", as a quiet continuation of the heading.
 *
 * ⚠️ THE NAME IS SHOWN WHOLE. It truncates only when the title row really runs out of
 * width. It used to lose its last letters ("Blot Ads Mana…") on a wide panel because the
 * button was capped at `max-w-full` of a wrapper sized to its content, while `-ml-2`
 * pulled it 8px left: the cap was always 8px short of the name. The negative margin is on
 * the wrapper now, so the button's cap is its own full width.
 *
 * ⚠️ IT CARRIES A LABEL. A name alone ("Blot Studios") is just a name next to a heading,
 * and an owner with two accounts cannot tell what it scopes. "Account" is enough here,
 * since the only account a campaigns panel has is the ad account.
 */
const LABEL = "shrink-0 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate";
const NAME = "min-w-0 truncate text-[13px] font-medium text-ink";

export default function AdAccountSwitcher({ accounts, selectedAccountId, onSelect, isLoading }) {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const close = useCallback(() => setIsOpen(false), []);
  useClickOutside(wrapperRef, close, isOpen);

  // Escape closes it and hands focus back, which no pointer listener covers.
  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      close();
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, close]);

  if (isLoading) return <div className="h-7 w-40 rounded-md bg-slate/10 animate-pulse" />;
  if (!accounts.length) return null;

  // One account is a fact, not a choice. Show it, don't offer a menu of one.
  if (accounts.length === 1) {
    return (
      <span className="flex min-w-0 items-baseline gap-1.5">
        <span className={LABEL}>Account</span>
        <span className={NAME} title={accounts[0].name}>{accounts[0].name}</span>
      </span>
    );
  }

  const selected = accounts.find((a) => a.id === selectedAccountId);

  return (
    <div ref={wrapperRef} className="relative -ml-2 min-w-0">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        className={`flex min-w-0 max-w-full items-baseline gap-1.5 rounded-md px-2 py-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-plum/60 ${
          isOpen ? "bg-ink/5" : "hover:bg-ink/5"
        }`}
      >
        <span className={LABEL}>Account</span>
        <span className={NAME} title={selected?.name}>{selected?.name || "Choose one"}</span>
        <ChevronDownIcon
          className={`h-3.5 w-3.5 shrink-0 self-center text-slate transition-transform ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && (
        <AdAccountMenu
          accounts={accounts}
          selectedAccountId={selectedAccountId}
          onSelect={(id) => { close(); onSelect(id); }}
        />
      )}
    </div>
  );
}
