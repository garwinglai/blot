"use client";

import { useEffect, useRef, useState } from "react";
import { MapPinIcon, PencilSquareIcon, TrashIcon } from "@heroicons/react/24/outline";

/**
 * Google Places autocomplete address input — uses the NEW Places API
 * via `PlaceAutocompleteElement` (loaded through importLibrary).
 *
 * Interaction model:
 *   - If value is set, render a read-only display row with an Edit button.
 *   - Click Edit (or mount with no value) to reveal the autocomplete input.
 *   - Pick a place from Google's dropdown to buffer it as "pending".
 *   - Click Save to commit — fires onSelect with the structured address.
 *   - Click Cancel to discard the pending pick and revert to the display row.
 *
 * Commit only on Save so typing mid-address can't overwrite the saved state.
 */

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;

/**
 * Tell the server the widget degraded, once per mount.
 *
 * We decided against a server-side geocoder on the argument that city targeting
 * covers the same need without coordinates — a judgement made with no data on how
 * often this actually fails. This is that data. Fire-and-forget: a diagnostic must
 * never be the reason someone can't enter their address.
 */
function reportLoadFailure(reason, surface) {
  try {
    fetch("/api/diagnostics/address-autocomplete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason, surface }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* diagnostics are never load-bearing */
  }
}

let mapsLoaderPromise = null;

/**
 * Install the Google Maps JS "inline bootstrap loader".
 *
 * Required because the NEW Places API (`PlaceAutocompleteElement`) is only
 * reachable through `google.maps.importLibrary("places")`, and that method
 * is ONLY defined when the bootstrap loader is used. Loading the Maps JS via
 * a direct `<script src="...maps/api/js">` tag returns a legacy v3 bundle
 * that doesn't expose `importLibrary` — that's the "importLibrary is not a
 * function" error you were seeing.
 *
 * Snippet source:
 * https://developers.google.com/maps/documentation/javascript/load-maps-js-api
 */
function loadGoogleMaps() {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google);
  if (mapsLoaderPromise) return mapsLoaderPromise;
  if (!API_KEY) {
    return Promise.reject(new Error("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY not set"));
  }

  mapsLoaderPromise = new Promise((resolve, reject) => {
    try {
      // Inline bootstrap loader — minified directly from Google's official
      // snippet. It defines `window.google.maps.importLibrary` and lazily
      // loads the actual Maps JS bundle when a library is first requested.
      /* eslint-disable */
      (g => { var h, a, k, p = "The Google Maps JavaScript API", c = "google", l = "importLibrary", q = "__ib__", m = document, b = window; b = b[c] || (b[c] = {}); var d = b.maps || (b.maps = {}), r = new Set(), e = new URLSearchParams(), u = () => h || (h = new Promise(async (f, n) => { await (a = m.createElement("script")); e.set("libraries", [...r] + ""); for (k in g) e.set(k.replace(/[A-Z]/g, t => "_" + t[0].toLowerCase()), g[k]); e.set("callback", c + ".maps." + q); a.src = `https://maps.${c}apis.com/maps/api/js?` + e; d[q] = f; a.onerror = () => h = n(Error(p + " could not load.")); a.nonce = m.querySelector("script[nonce]")?.nonce || ""; m.head.append(a); })); d[l] ? console.warn(p + " only loads once. Ignoring:", g) : d[l] = (f, ...n) => r.add(f) && u().then(() => d[l](f, ...n)); })({ key: API_KEY, v: "weekly" });
      /* eslint-enable */
      // Bootstrap is synchronous — importLibrary is now defined. The actual
      // Maps JS bundle loads on the first importLibrary call.
      resolve(window.google);
    } catch (err) {
      mapsLoaderPromise = null;
      reject(err);
    }
  });

  return mapsLoaderPromise;
}

function extractComponent(components, types) {
  for (const t of types) {
    const match = components?.find((c) => c.types?.includes(t));
    if (match) return match.shortText || match.short_name || match.longText || match.long_name || "";
  }
  return "";
}

export function AddressAutocomplete({
  value = "",
  onSelect,
  // Optional. When provided, the read-only display row shows a Remove button
  // that clears the saved address. Must live here (not in the parent) because
  // the snapshot below only grows forward — a parent clearing `value` alone
  // would still display the old address.
  onRemove,
  // When true, a pick commits immediately (fires onSelect + shows the address)
  // with no intermediate Save/Cancel step. Used where the parent owns the
  // confirm action (e.g. the chat address card's "Use this address" button).
  autoCommit = false,
  placeholder = "Enter your business address",
  disabled,
  className = "",
  // Names the screen this instance is on, so the diagnostic can tell a Brand Kit
  // failure from a chat-card one without guessing from timestamps.
  surface = "unknown",
  // What to tell the user when addresses can't be verified here. Callers that
  // have a working alternative on screen (Brand Kit has "cities you serve") point
  // at it; the rest fall back to the generic line.
  unavailableHint = null,
  // False when the saved address has no coordinates — see the warning below.
  verified = true,
}) {
  const containerRef = useRef(null);
  const elementRef = useRef(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [failureReason, setFailureReason] = useState("");
  // Display mode (locked view) vs Editing mode (autocomplete visible).
  const [editing, setEditing] = useState(!value);
  // Buffered pick — commits to onSelect only when user clicks Save.
  const [pending, setPending] = useState(null);
  // Snapshot of the last truthy value the parent gave us. Used as a revert
  // target for Cancel so a transient parent re-render (e.g. autosave
  // revalidation briefly yielding an empty address) can't erase the
  // displayed address. The snapshot only grows forward — once we've seen
  // a real address, Cancel will always return to it even if `value` is
  // momentarily falsy.
  const [snapshot, setSnapshot] = useState(value || "");
  useEffect(() => {
    if (value) setSnapshot(value);
  }, [value]);
  const displayValue = value || snapshot;

  // ⚠️ `editing` starts from whether there WAS a value at mount, and the brand kit
  // loads async — so on a cold render the address is absent, the field opens in
  // edit mode, and when the real address arrives moments later nothing switches it
  // back. The owner sees an empty box above a saved address. Only the none →
  // present transition is watched, so a user who deliberately clicked Edit is
  // never yanked out of it. LocalPanel already does exactly this; this component
  // was the copy that missed it.
  const prevValue = useRef(value);
  useEffect(() => {
    if (value && !prevValue.current) setEditing(false);
    prevValue.current = value;
  }, [value]);

  // ⚠️ THE DEAD STATE: not editing, and nothing to display. The read-only row
  // needs a value to render, so this falls through to the editing markup — but the
  // effect that mounts the Google widget early-returns while `editing` is false,
  // so the container stays empty and the user gets an inert box with no input, no
  // address and no way forward. Whatever produced it (a value that never arrived,
  // a save that committed nothing), reopening the editor is always the right
  // recovery, so make the state unreachable rather than trusting nothing lands in it.
  useEffect(() => {
    if (!editing && !displayValue) setEditing(true);
  }, [editing, displayValue]);

  // Commit a picked place. In autoCommit mode fire onSelect + show it right away;
  // otherwise buffer it for the internal Save button. Held in a ref so the
  // gmp-select listener (bound once per editing cycle) always calls the latest.
  const commitRef = useRef(null);
  commitRef.current = (picked) => {
    if (autoCommit) {
      setSnapshot(picked.line1 || "");
      setEditing(false);
      onSelect?.(picked);
    } else {
      setPending(picked);
    }
  };

  useEffect(() => {
    if (!editing) return;
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;

    loadGoogleMaps()
      .then(async (google) => {
        if (cancelled || !container) return;
        let PlaceAutocompleteElement;
        try {
          ({ PlaceAutocompleteElement } = await google.maps.importLibrary("places"));
        } catch (err) {
          // importLibrary failed — most likely Places API (New) isn't enabled
          // on the key's project, or the key is restricted away from it.
          console.warn("[AddressAutocomplete] importLibrary(places) failed:", err);
          setFailureReason(err?.message || "Places library failed to load");
          setLoadFailed(true);
          reportLoadFailure(err?.message || "importLibrary(places) failed", surface);
          return;
        }
        const el = new PlaceAutocompleteElement();
        el.style.width = "100%";
        el.style.display = "block";
        // Pin the widget's color-scheme to BLOT's theme (not the OS preference)
        // so the shadow-DOM dropdown surface matches our host. Forcing "light"
        // here would render a white dropdown while our on-surface text token
        // (--color-ink) flips light in dark mode — i.e. invisible text. Reading
        // the `.dark` class on <html> keeps Google's Material surface dark when
        // Blot is dark and light when Blot is light, independent of the OS.
        const blotDark =
          typeof document !== "undefined" &&
          document.documentElement.classList.contains("dark");
        el.style.colorScheme = blotDark ? "dark" : "light";
        // Theme the web component (input + dropdown) to Blot's brand.
        el.style.color = "var(--color-ink)";
        el.style.backgroundColor = "var(--color-paper)";
        el.style.fontFamily = "inherit";
        el.style.fontSize = "13px";
        // Visible container border + radius so the edit target is clear.
        // slate/20 matches every other intake input (border border-slate/20
        // rounded-lg). rgba form because the web component doesn't expose
        // a Tailwind opacity slot.
        el.style.border = "1px solid rgba(125, 135, 145, 0.2)";
        el.style.borderRadius = "8px";
        el.style.boxSizing = "border-box";
        el.style.transition = "border-color 150ms ease";
        // Darken the border on hover/focus-within to give the field the same
        // interactive feedback as our <input> elements.
        el.addEventListener("mouseenter", () => {
          el.style.borderColor = "rgba(125, 135, 145, 0.4)";
        });
        el.addEventListener("mouseleave", () => {
          el.style.borderColor = "rgba(125, 135, 145, 0.2)";
        });
        el.addEventListener("focusin", () => {
          el.style.borderColor = "rgba(121, 93, 165, 0.4)"; // plum/40
        });
        el.addEventListener("focusout", () => {
          el.style.borderColor = "rgba(125, 135, 145, 0.2)";
        });
        // Map Material tokens -> Blot palette so the dropdown follows brand
        // regardless of system light/dark preference.
        el.style.setProperty("--gmp-mat-color-surface", "var(--color-paper)");
        el.style.setProperty("--gmp-mat-color-on-surface", "var(--color-ink)");
        el.style.setProperty("--gmp-mat-color-on-surface-variant", "var(--color-slate)");
        el.style.setProperty("--gmp-mat-color-primary", "var(--color-plum)");
        // Text/icons on the plum primary — plum is a constant mid-dark purple
        // in both themes, so this must stay light. cream is the fixed light
        // anchor (paper would flip dark and vanish against plum in dark mode).
        el.style.setProperty("--gmp-mat-color-on-primary", "var(--color-cream)");
        el.style.setProperty("--gmp-mat-color-outline", "var(--color-silver)");
        el.style.setProperty("--gmp-mat-color-outline-decorative", "var(--color-silver)");
        el.style.setProperty("--gmp-mat-color-hover-state", "rgba(121, 93, 165, 0.08)");
        el.style.setProperty("--gmp-mat-color-focus-state", "rgba(121, 93, 165, 0.12)");
        el.style.setProperty("--gmp-mat-font-family", "var(--font-sans)");

        el.addEventListener("gmp-select", async (event) => {
          const prediction = event.placePrediction;
          if (!prediction) return;
          const place = prediction.toPlace();
          await place.fetchFields({
            fields: ["addressComponents", "location", "formattedAddress", "id"],
          });

          const comps = place.addressComponents || [];
          const streetNumber = extractComponent(comps, ["street_number"]);
          const route = extractComponent(comps, ["route"]);
          const line1 = place.formattedAddress
            || [streetNumber, route].filter(Boolean).join(" ");

          commitRef.current({
            line1,
            line2: "",
            city: extractComponent(comps, ["locality", "postal_town", "sublocality"]),
            region: extractComponent(comps, ["administrative_area_level_1"]),
            postal_code: extractComponent(comps, ["postal_code"]),
            country: extractComponent(comps, ["country"]),
            lat: typeof place.location?.lat === "function" ? place.location.lat() : place.location?.lat,
            lng: typeof place.location?.lng === "function" ? place.location.lng() : place.location?.lng,
            place_id: place.id || "",
          });
        });

        container.replaceChildren(el);
        elementRef.current = el;
      })
      .catch((err) => {
        if (!cancelled) {
          console.warn("[AddressAutocomplete]", err.message);
          setFailureReason(err?.message || "Google Maps failed to load");
          setLoadFailed(true);
          reportLoadFailure(err?.message || "Google Maps failed to load", surface);
        }
      });

    return () => {
      cancelled = true;
      // ⚠️ REMOVE ONLY WHAT WE ADDED. This used to call
      // `container.replaceChildren()`, which wipes every child of that node —
      // and React reuses the node. Leaving edit mode renders the read-only row
      // into the SAME div (same element type, same position, so reconciliation
      // keeps the DOM node), React inserts the pin, address and Edit button, and
      // then this cleanup runs after commit and deletes all three. The result was
      // an empty bordered box sitting over a perfectly good saved address — it
      // only looked right after a reload, because a reload has no prior edit
      // session and therefore no cleanup to run. Diagnosed 2026-08-17 from two
      // screenshots with identical state and different DOM.
      const el = elementRef.current;
      if (el?.parentNode === container) container.removeChild(el);
      elementRef.current = null;
    };
  }, [editing, surface]);

  /**
   * ⚠️ SNAPSHOT BEFORE COMMITTING, or the row goes blank on save. The autoCommit
   * path has always done this; this one did not, so after clicking Save the
   * component held no local copy of the address and depended entirely on the
   * parent's `value` coming back. Brand Kit's save is optimistic and debounced, so
   * for that gap `displayValue` is empty, the read-only row can't render, and the
   * field falls through to the blank autocomplete — the address visibly vanishes
   * and only a page refresh brings it back. Reported live 2026-08-17.
   *
   * Keeping the two commit paths symmetrical is the actual fix; the parent's value
   * then only ever confirms what is already on screen.
   */
  const handleSave = () => {
    if (pending) {
      setSnapshot(pending.line1 || "");
      onSelect?.(pending);
      setPending(null);
    }
    setEditing(false);
  };

  const handleCancel = () => {
    setPending(null);
    setEditing(false);
  };

  const handleRemove = () => {
    setPending(null);
    setSnapshot("");
    // Editing mode so the empty state shows the autocomplete input, same as
    // mounting with no value.
    setEditing(true);
    onRemove?.();
  };

  // Fallback: plain text input + Save/Cancel when Google Maps fails to load or
  // the Places library can't be imported. The typed address still saves — it is
  // real business data and the flow must not dead-end — but the copy no longer
  // implies it will work for targeting.
  //
  // ⚠️ IT USED TO SAY "Type your address and save", FULL STOP. That reads as "this
  // works". It does not: radius targeting needs coordinates, a typed line has
  // none, and the campaign would come back asking for a location the owner had
  // just entered — the loop reported on 2026-08-16. Naming the limit and pointing
  // at the control that does work (cities, which need no coordinates) is the
  // difference between a degraded path and a confusing one.
  if (loadFailed) {
    return (
      <div className={className}>
        <div className="relative">
          <MapPinIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate/50 pointer-events-none" />
          <input
            type="text"
            defaultValue={value}
            onChange={(e) => setPending({ line1: e.target.value, lat: null, lng: null, place_id: "" })}
            placeholder={placeholder}
            disabled={disabled}
            className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate/20 bg-paper text-[13px] text-ink placeholder:text-slate/40 hover:border-slate/40 focus:border-plum/40 outline-none transition-colors"
          />
        </div>
        <p className="text-[11px] text-ink/50 mt-1 leading-snug">
          {unavailableHint
            || "Address lookup is unavailable right now, so an address typed here can't be used to target a radius. You can still save it as a record."}
        </p>
        <div className="flex items-center justify-end gap-2 mt-2">
          {displayValue && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={disabled}
              className="text-[12px] text-slate/60 hover:text-ink/70 transition-colors px-3 py-1.5"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={disabled || !pending?.line1}
            className={`text-[12px] font-medium rounded-md px-3 py-1.5 transition-colors
              ${pending?.line1
                ? "bg-coal text-cream hover:bg-coal/85"
                : "bg-slate/15 text-slate/40 cursor-not-allowed"
              }`}
          >
            Save
          </button>
        </div>
      </div>
    );
  }

  // Read-only display with Edit affordance. Uses displayValue (value or
  // last-known snapshot) so a transient empty value doesn't blank the row.
  if (!editing && displayValue) {
    return (
      <div className={className}>
        {/* ⚠️ `min-w-0` IS LOAD-BEARING, not tidiness. A flex child defaults to
            min-width:auto, so `flex-1 truncate` can resolve to zero width inside a
            constrained row — and because truncate sets overflow:hidden, a zero-width
            item hides its text COMPLETELY rather than clipping it with an ellipsis.
            The row then renders as an empty box with a saved address inside it,
            which is exactly what was reported on 2026-08-17: the diagnostic showed
            editing=false and a 41-character value while the field looked blank. */}
        {/* ⚠️ KEYED SO REACT NEVER REUSES THIS NODE for the widget container below.
            Both branches render a div in the same slot, so reconciliation keeps the
            same DOM element across the edit → display switch — which is how an
            imperative `replaceChildren` in the widget's cleanup came to delete this
            row's contents. The cleanup is precise now; distinct keys mean React
            can't hand the two a shared node in the first place. */}
        <div
          key="address-display"
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border bg-paper ${verified ? "border-slate/20" : "border-amber-500/40"}`}
        >
          <MapPinIcon className={`w-4 h-4 shrink-0 ${verified ? "text-slate/50" : "text-amber-600"}`} />
          <span className="min-w-0 flex-1 truncate text-[13px] text-ink">{displayValue}</span>
          <button
            type="button"
            onClick={() => setEditing(true)}
            disabled={disabled}
            className="flex items-center gap-1 text-[11px] text-slate/60 hover:text-ink/70 transition-colors shrink-0 self-center"
          >
            <PencilSquareIcon className="w-3.5 h-3.5" />
            Edit
          </button>
        </div>
        {/* ⚠️ AN ADDRESS WITHOUT COORDINATES CANNOT TARGET ANYTHING, and until now it
            looked identical to one that could. It is stored as a street line with
            no lat/lng — which happens when the Places widget failed and the user
            typed it — so a radius has no centre and the campaign comes back saying
            it has no location, about the address sitting right there on screen.
            Saying so here is what stops that from reading like a bug in Blot. */}
        {!verified && (
          <p className="mt-1.5 text-[11px] text-amber-700 leading-snug">
            We couldn&apos;t pin this address to a map, so it can&apos;t be used to target a radius.
            Re-enter it and pick from the suggestions, or set the cities you serve instead.
          </p>
        )}
        {onRemove && (
          <div className="mt-2 flex justify-start">
            <button
              type="button"
              onClick={handleRemove}
              disabled={disabled}
              className="flex items-center gap-1 text-[11px] text-slate/60 hover:text-red-600 transition-colors"
            >
              <TrashIcon className="w-3.5 h-3.5" />
              Remove
            </button>
          </div>
        )}
      </div>
    );
  }

  // Editing mode: autocomplete input + Save/Cancel buttons.
  return (
    <div className={className}>
      <div
        key="address-widget"
        ref={containerRef}
        className="w-full [&_gmp-place-autocomplete]:block [&_gmp-place-autocomplete]:w-full"
      />
      {pending && (
        <p className="text-[11px] text-slate/60 mt-1.5 leading-snug">
          Picked: {pending.line1}
        </p>
      )}
      {/* autoCommit commits on pick, so the Save/Cancel step is meaningless — the
          parent owns the confirm action (e.g. the card's "Use this address" or
          the Region editor's read-only row + Edit/Cancel). */}
      {!autoCommit && (
        <div className="flex items-center justify-end gap-2 mt-2">
          {displayValue && (
            <button
              type="button"
              onClick={handleCancel}
              disabled={disabled}
              className="text-[12px] text-slate/60 hover:text-ink/70 transition-colors px-3 py-1.5"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={disabled || !pending}
            className={`text-[12px] font-medium rounded-md px-3 py-1.5 transition-colors
              ${pending
                ? "bg-coal text-cream hover:bg-coal/85"
                : "bg-slate/15 text-slate/40 cursor-not-allowed"
              }`}
          >
            Save
          </button>
        </div>
      )}
    </div>
  );
}

export default AddressAutocomplete;
