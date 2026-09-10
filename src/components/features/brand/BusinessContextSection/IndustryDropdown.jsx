"use client";

import { useState, useRef } from "react";
import { useClickOutside } from "@/hooks";
import { useFieldsReadOnly } from "@/components/ui";
import { getIndustryByLabel, getIndustryOptions } from "@/playbooks/industriesMeta";

/**
 * Industry picker — searchable 28-item list from industriesMeta.js.
 * Shows a compliance disclaimer inline below the picker when the chosen
 * industry carries Meta's special_ad_categories or restricted-category flags.
 *
 * Props:
 *  - value (string): current industry label
 *  - onChange (string → void): called when user picks
 *  - needsConfirmation (bool): when true, requires user to tick a "this is
 *    correct" checkbox before save/continue. Used in onboarding where the
 *    industry is AI-prefilled from Firecrawl and high-stakes enough to
 *    demand explicit human verification.
 *  - confirmed (bool): controlled confirmation state (required if needsConfirmation)
 *  - onConfirmedChange (bool → void): controlled handler (required if needsConfirmation)
 */
export default function IndustryDropdown({
  value,
  onChange,
  needsConfirmation = false,
  confirmed = false,
  onConfirmedChange,
  invalid = false,
  /**
   * ⚠️ REQUIRED INSIDE A MODAL, AND THE DEFAULT IS WRONG THERE. The float below
   * is `lg:absolute lg:left-full`, which puts the confirmation beside the picker
   * in the wide Brand Kit form — correct there, because stacking it would push
   * the next field down. In a max-w-md dialog `left-full` is OUTSIDE the dialog:
   * the checkbox and the compliance disclaimer render over the page behind it,
   * detached from the box they belong to. Seen live on the /start industry gate.
   */
  stackedConfirmation = false,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const readOnly = useFieldsReadOnly();
  const ref = useRef(null);

  useClickOutside(ref, () => setIsOpen(false));

  const options = getIndustryOptions();
  const filtered = options.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()));
  const current = getIndustryByLabel(value);
  const disclaimer = current?.disclaimer || null;

  const handlePick = (label) => {
    onChange(label);
    setIsOpen(false);
    setSearch("");
    // Picking manually auto-confirms when the caller tracks confirmation —
    // the user's explicit click IS the confirmation. AI-prefilled values
    // arrive without a click, which is why confirmation stays false for
    // those until the user ticks the box.
    if (needsConfirmation) onConfirmedChange?.(true);
  };

  return (
    <div ref={ref} className="relative">
      {/* ⚠️ STILL A BUTTON WHEN READ-ONLY, JUST ONE THAT DOES NOT OPEN. The
          industry is the one field here that is not a text box, so it cannot
          carry `readOnly` the way Input and TextArea do — `disabled` would grey
          out the answer, which on a panel built to be read is the wrong half to
          hide. See ReadOnlyFields. */}
      <button
        type="button"
        onClick={() => !readOnly && setIsOpen(!isOpen)}
        aria-disabled={readOnly || undefined}
        aria-expanded={readOnly ? undefined : isOpen}
        className={`w-full h-9 px-3 rounded-md border bg-paper text-ink text-sm text-left focus:outline-none focus:ring-2 ${
          invalid ? "border-apricot focus:ring-apricot" : "border-silver focus:ring-plum"
        } ${readOnly ? "cursor-default" : ""}`}
      >
        <span className={value ? "text-ink" : "text-slate"}>
          {value || "Select industry..."}
        </span>
      </button>

      {isOpen && !readOnly && (
        <div className="absolute z-10 w-full mt-1 bg-paper border border-silver rounded-md shadow-lg max-h-60 overflow-auto">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            className="w-full px-3 py-2 border-b border-silver text-sm focus:outline-none"
            autoFocus
          />
          {filtered.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => handlePick(o.label)}
              className={`w-full px-3 py-2 text-left text-sm hover:bg-silver/30 ${
                value === o.label ? "bg-plum/10 text-plum" : "text-ink"
              }`}
            >
              {o.label}
            </button>
          ))}
          {filtered.length === 0 && (
            <div className="px-3 py-2 text-sm text-slate">No match — try another term.</div>
          )}
        </div>
      )}

      {/* Disclaimer + AI-prefilled confirmation. In onboarding (needsConfirmation)
          both are floated to the right of the dropdown at lg+ so they don't
          push the Audience field down. On narrower screens they fall back
          inline. In settings (no needsConfirmation), the disclaimer alone
          stays inline as before. */}
      {(disclaimer || (needsConfirmation && value)) && (
        <div
          className={
            needsConfirmation && !stackedConfirmation
              ? "mt-2 space-y-2 lg:mt-0 lg:absolute lg:left-full lg:top-0 lg:ml-4 lg:w-64 lg:z-[5]"
              : "mt-2 space-y-2"
          }
        >
          {/* Unconfirmed, this is a blocking step, so it carries the same
              apricot weight as a missing required field. Once ticked it drops
              back to a quiet one-line receipt — it only asks for attention
              while it still needs an answer. */}
          {needsConfirmation && value && (
            <label
              className={`flex items-start gap-2.5 cursor-pointer rounded-md border px-3 py-2.5 transition-colors ${
                confirmed
                  ? "border-silver/60 bg-transparent"
                  : "border-apricot bg-apricot/[0.08] hover:bg-apricot/[0.14]"
              }`}
            >
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => onConfirmedChange?.(e.target.checked)}
                className="mt-px w-[18px] h-[18px] shrink-0 rounded border-slate/40 accent-plum cursor-pointer"
              />
              <span className="text-[12px] leading-snug">
                <span className={`block font-medium ${confirmed ? "text-slate" : "text-ink"}`}>
                  {confirmed ? "Industry confirmed" : "Confirm your industry"}
                </span>
                {!confirmed && (
                  <span className="mt-1 block text-ink/70">
                    Check this box to continue. What Meta lets you advertise depends on getting it right.
                  </span>
                )}
              </span>
            </label>
          )}
          {/* text-ink, not text-coal: coal is a fixed-contrast anchor that
              never flips in dark mode, so it stayed near-black on the dark
              paper and the disclaimer was unreadable. Matches the ink/75
              confirmation label above it. */}
          {disclaimer && (
            <div className="rounded-md border border-apricot/30 bg-apricot/[0.06] px-3 py-2 text-[12px] leading-snug text-ink/80">
              {disclaimer}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
