"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { SkeletonBar, SkeletonBlock } from "@/components/ui";
import { lookupCompanies } from "@/hooks/research/useResearchRuns";
import { placement } from "@/components/ui/SelectPopover/placement";
import { useAnchoredPopover } from "@/components/ui/SelectPopover/useAnchoredPopover";

/**
 * Name the competitors you want looked at, or name none and let Blot find them.
 *
 * ⚠️ A TYPED NAME IS NOT AN ADVERTISER, AND RESOLVING IT SILENTLY WOULD RESEARCH
 * THE WRONG COMPANY. The Ad Library matches names fuzzily and its first result is
 * regularly not the brand anyone meant — measured live, "Bloom" returns Asharq
 * Bloomberg, Bloomberg and Mike Bloomberg before anything called Bloom, and
 * "Allbirds" returns the real 267k-follower page beside a 32-follower "Allbirds
 * Nordic" and an unrelated page filed under Business Supply Service. So a name
 * becomes a pill only after a human has pointed at a specific page, and the
 * follower count and category are shown because they are what makes that choice
 * possible.
 *
 * ⚠️ THE COMMA COMMITS, WHICH IS WHY IT IS NOT THE SEARCH TRIGGER. Typing
 * "Rhykin, PuppyPad" should feel like a list, but each name still has to be
 * resolved, so the comma opens the picker for what was typed rather than
 * silently accepting it.
 *
 * ⚠️ THE LIST FLOATS OVER THE FORM RATHER THAN PUSHING IT DOWN. It used to be a
 * sibling in the column, so six rows of matches shoved the run button most of a
 * screen lower — the field you were typing in stayed put while everything you
 * were about to click ran away from the pointer, and on a short panel the button
 * left the viewport entirely. Anchored and portalled, for the same reason the
 * other popovers in this panel are: the panel clips twice over, so an absolute
 * list would simply be cut off instead.
 *
 * ⚠️ IT SEARCHES AS YOU TYPE, BUT NOT ON EVERY KEYSTROKE, AND THE GAP BETWEEN
 * THOSE IS THE WHOLE DESIGN. Resolving a name costs one provider credit and
 * about six seconds — measured at 5.8s, 6.4s and 5.5s across three consecutive
 * lookups, because the provider scrapes the Ad Library website. Firing per
 * keystroke would spend six credits typing "Rhykin" and leave five slow requests
 * racing to overwrite each other's results. So a pause in typing is the trigger:
 * it feels like search-as-you-type and costs one call. Enter still fires
 * immediately for anyone who does not want to wait for the pause.
 */
const MAX = 5;
const DEBOUNCE_MS = 450;
const MIN_CHARS = 2;

export default function CompetitorInput({ picked, onChange, disabled }) {
  const { open, setOpen, close, rect, anchorRef, floatRef } = useAnchoredPopover();
  const [text, setText] = useState("");
  const [options, setOptions] = useState(null);
  const [looking, setLooking] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);

  const full = picked.length >= MAX;

  const look = useCallback(async (raw) => {
    const query = raw.replace(/,/g, "").trim();
    if (query.length < MIN_CHARS) return;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setLooking(true);
    setError(null);
    try {
      const found = await lookupCompanies(query, { signal: ctrl.signal });
      // Already-picked pages are not offers.
      const fresh = found.filter((c) => !picked.some((p) => p.page_id === c.page_id));
      setOptions(fresh);
      if (!fresh.length) setError(`No advertiser called "${query}" runs ads Blot can read.`);
    } catch (err) {
      if (err.name !== "AbortError") setError(err.message);
    } finally {
      setLooking(false);
    }
  }, [picked]);

  /**
   * ⚠️ THE TIMER IS CLEARED ON EVERY CHANGE, INCLUDING UNMOUNT. Without the
   * cleanup a lookup fires after the owner has picked someone and moved on,
   * which spends a credit and then calls setState on a component that is gone.
   */
  useEffect(() => {
    const query = text.replace(/,/g, "").trim();
    if (query.length < MIN_CHARS || full) return undefined;
    const id = setTimeout(() => look(text), DEBOUNCE_MS);
    return () => clearTimeout(id);
    // `look` is recreated whenever `picked` changes, and a re-run there would
    // restart the timer on every pill added. The text is what should drive it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, full]);

  useEffect(() => () => abortRef.current?.abort(), []);

  /**
   * ⚠️ THE FLOATING LIST OPENS ON WORK, NOT ON FOCUS. There is nothing to show
   * until a lookup is running or has answered, and a panel that appeared on
   * focus would cover the form every time the field was clicked into.
   *
   * A click outside still closes it (the hook), and typing again re-opens it —
   * `looking` flips, which is a change this effect sees.
   */
  useEffect(() => {
    setOpen(looking || options?.length > 0 || !!error);
  }, [looking, options, error, setOpen]);

  const add = (company) => {
    onChange([...picked, { page_id: company.page_id, page_name: company.page_name }]);
    setText("");
    setOptions(null);
    setError(null);
  };

  const remove = (pageId) => onChange(picked.filter((p) => p.page_id !== pageId));

  const onKeyDown = (e) => {
    if (e.key === "," || e.key === "Enter") {
      e.preventDefault();
      if (!full) look(text);
    }
    // Backspace on an empty box removes the last pill, the way every tag input does.
    if (e.key === "Backspace" && !text && picked.length) remove(picked[picked.length - 1].page_id);
  };

  return (
    <div className="space-y-2">
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {picked.map((p) => (
            <span
              key={p.page_id}
              className="inline-flex items-center gap-1 rounded-full bg-ink/[0.07] py-1 pl-2.5 pr-1 text-[12.5px] font-medium leading-none text-ink"
            >
              {p.page_name}
              <button
                type="button"
                onClick={() => remove(p.page_id)}
                disabled={disabled}
                className="rounded-full p-0.5 text-slate transition-colors hover:text-ink"
                aria-label={`Remove ${p.page_name}`}
              >
                <XMarkIcon className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div ref={anchorRef}>
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            // Clearing the old answer as soon as the text changes is what stops a
            // list of matches for a name the owner has already typed past.
            setOptions(null);
            setError(null);
            // A trailing comma is the owner finishing a name, so it does not wait
            // for the pause.
            if (e.target.value.endsWith(",")) look(e.target.value);
          }}
          onKeyDown={onKeyDown}
          disabled={disabled || full}
          placeholder={full
            ? `That's ${MAX}, the most Blot will study at once`
            : "Start typing a competitor's name"}
          className="w-full rounded-lg border border-slate/20 bg-transparent px-3 py-2 text-[13px] text-ink placeholder:text-slate/70 focus:border-slate/40 focus:outline-none disabled:opacity-50"
        />
      </div>

      {/* ⚠️ THE DROPDOWN ITSELF APPEARS ON THE KEYSTROKE, NOT WHEN THE ANSWER
          DOES. Resolving a name takes six seconds — measured across three
          consecutive lookups at 5.8s, 6.4s and 5.5s, because the provider
          scrapes the Ad Library website — and a line of grey text under an
          unchanged input does not read as "working", it reads as "nothing
          happened, press it again". Rows in the shape of the real ones say the
          list is coming and where it will be.

          ⚠️ SIX SECONDS IS ALSO WHY THE LOOKUP IS DEBOUNCED RATHER THAN FIRED PER
          KEYSTROKE. At one provider credit per call, typing "Rhykin" would spend
          six of them on five requests racing to overwrite each other.

          ⚠️ AND IT FLOATS, so none of it moves the run button. */}
      {open && rect && createPortal((
        <div
          ref={floatRef}
          style={placement(rect, { vw: window.innerWidth, vh: window.innerHeight })}
          className="fixed z-[100] overflow-hidden rounded-lg border border-slate/20 bg-raised shadow-lg"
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
                    onClick={() => { add(c); close(); }}
                    className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-slate/10"
                  >
                    {c.image_url && (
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
