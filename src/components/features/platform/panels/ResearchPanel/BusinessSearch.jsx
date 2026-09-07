"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { SkeletonBar, SkeletonBlock } from "@/components/ui";
import { lookupCompanies } from "@/hooks/research/useResearchRuns";
import { placement } from "@/components/ui/SelectPopover/placement";
import { useAnchoredPopover } from "@/components/ui/SelectPopover/useAnchoredPopover";
import SearchButton from "./SearchButton";

const DEBOUNCE_MS = 450;
const MIN_CHARS = 2;

/**
 * Find one advertiser, then read everything they run.
 *
 * ⚠️ A TYPED NAME IS NOT AN ADVERTISER, AND RESOLVING IT SILENTLY WOULD READ THE
 * WRONG COMPANY. The Ad Library matches names fuzzily and its first result is
 * regularly not the brand anyone meant — measured live, "Bloom" returns Asharq
 * Bloomberg, Bloomberg and Mike Bloomberg before anything called Bloom, and
 * "Allbirds" returns the real 267k-follower page beside a 32-follower "Allbirds
 * Nordic". So a name becomes a search only after a human has pointed at a
 * specific page, and the follower count is shown because it is the fact that
 * makes that choice possible.
 *
 * ⚠️ IT SEARCHES AS YOU TYPE, BUT NOT ON EVERY KEYSTROKE, AND THE GAP BETWEEN
 * THOSE IS THE WHOLE DESIGN. Resolving a name costs one provider credit and
 * about six seconds (measured 5.8s / 6.4s / 5.5s across three lookups, because
 * the provider scrapes the Ad Library website). Firing per keystroke would spend
 * six credits typing "Rhykin" and leave five slow requests racing to overwrite
 * each other. Enter fires immediately for anyone who does not want to wait.
 *
 * ⚠️ THE SKELETON APPEARS ON THE KEYSTROKE, NOT WHEN THE ANSWER DOES. Six seconds
 * of an unchanged input does not read as "working", it reads as "nothing
 * happened, press it again".
 *
 * ⚠️ PORTALLED, like every other popover in this panel: it sits inside two
 * clipping ancestors, so an absolutely positioned list is simply cut off.
 */
export default function BusinessSearch({ value, onChange, onPick, disabled }) {
  const { open, setOpen, close, rect, anchorRef, floatRef } = useAnchoredPopover();
  const [options, setOptions] = useState(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const look = useCallback(async (raw) => {
    const query = raw.trim();
    if (query.length < MIN_CHARS) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLooking(true);
    setError(null);
    try {
      const found = await lookupCompanies(query, { signal: ctrl.signal });
      setOptions(found);
      if (!found.length) setError(`No advertiser called “${query}” runs ads Blot can read.`);
    } catch (err) {
      if (err.name !== "AbortError") setError(err.message);
    } finally {
      setLooking(false);
    }
  }, []);

  /**
   * ⚠️ THE TIMER IS CLEARED ON EVERY CHANGE, INCLUDING UNMOUNT. Without the
   * cleanup a lookup fires after the owner has picked someone and moved on,
   * which spends a credit and then sets state on a component that is gone.
   */
  useEffect(() => {
    if (value.trim().length < MIN_CHARS) return undefined;
    const id = setTimeout(() => look(value), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [value, look]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // The list opens on WORK, not on focus: there is nothing to show until a
  // lookup is running or has answered, and a panel that appeared on focus would
  // cover the wall every time the field was clicked into.
  useEffect(() => {
    setOpen(looking || options?.length > 0 || !!error);
  }, [looking, options, error, setOpen]);

  const choose = (company) => {
    onPick({ page_id: company.page_id, page_name: company.page_name });
    setOptions(null);
    setError(null);
    close();
  };

  return (
    <div className="relative min-w-[170px] flex-1" ref={anchorRef}>
      <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate" />
      <input
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          // Clearing the old answer as the text changes is what stops a list of
          // matches for a name the owner has already typed past.
          setOptions(null);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); look(value); }
        }}
        disabled={disabled}
        enterKeyHint="search"
        placeholder="Start typing a brand name"
        aria-label="Search Meta's Ad Library by advertiser"
        // pr-[76px] is the button's width plus its inset. Without it the brand
        // name types straight underneath the button and disappears.
        className="h-[38px] w-full rounded-md border border-silver bg-paper pl-8 pr-[76px] text-sm text-ink placeholder:text-slate/70 hover:border-slate/40 focus:border-plum focus:outline-none disabled:opacity-50"
      />

      {/* ⚠️ THIS ONE LOOKS THE LIST UP, IT DOES NOT RUN THE SEARCH — and the
          difference is the whole design of this box. A brand name is not an
          advertiser until a human has pointed at a page, so the button skips the
          debounce and offers the matches; picking one is what reads their
          library. It is `type="button"` (via onClick) because both boxes share
          one form, and a bare button would submit the keyword box's phrase. */}
      <SearchButton
        onClick={() => look(value)}
        disabled={disabled || looking || value.trim().length < MIN_CHARS}
        busy={looking}
      />

      {open && rect && createPortal((
        <div
          ref={floatRef}
          style={placement(rect, { vw: window.innerWidth, vh: window.innerHeight })}
          className="fixed z-[100] overflow-hidden rounded-lg border border-silver bg-paper shadow-lg"
        >
          {error && <p className="px-3 py-2 text-[12px] text-apricot">{error}</p>}

          {looking && (
            <div className="p-1" aria-busy="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-2.5 px-2 py-1.5">
                  <SkeletonBlock className="h-7 w-7 shrink-0 rounded-full" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <SkeletonBar className={`h-3 ${["w-2/3", "w-1/2", "w-3/5"][i]}`} />
                    <SkeletonBar className={`h-2 ${["w-1/3", "w-2/5", "w-1/4"][i]}`} />
                  </div>
                </div>
              ))}
              <p className="px-2 pb-1 pt-0.5 text-[11.5px] text-slate">
                Searching the Ad Library. This takes a few seconds.
              </p>
            </div>
          )}

          {!looking && options?.length > 0 && (
            <ul className="max-h-72 overflow-y-auto p-1">
              {options.map((c) => (
                <li key={c.page_id}>
                  <button
                    type="button"
                    onClick={() => choose(c)}
                    className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate/10"
                  >
                    {c.image_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.image_url} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-ink">{c.page_name}</span>
                      {/* ⚠️ THE FOLLOWER COUNT IS THE DECIDING FACT. Two pages with
                          the same name are told apart by how many people follow
                          them, not by their category — a 32-follower page is not
                          the brand anyone meant. */}
                      <span className="block truncate text-[11.5px] text-slate">
                        {[c.category, followers(c)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ), document.body)}
    </div>
  );
}

/** Facebook likes, falling back to the Instagram following when the page has none. */
function followers(c) {
  const n = c.likes || c.instagram_followers;
  if (!n) return null;
  const pretty = n >= 1000000
    ? `${(n / 1000000).toFixed(1)}M`
    : n >= 1000 ? `${Math.round(n / 1000)}k` : String(n);
  return `${pretty} followers`;
}
