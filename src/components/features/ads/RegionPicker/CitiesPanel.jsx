"use client";

import { useEffect, useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

/**
 * City targeting for the Region picker.
 *
 * ⚠️ WHY THIS OPTION EXISTS. Local targeting used to mean one thing — a radius
 * around a saved street address — so a business that had never saved one could
 * not say where it operates at all. Live on 2026-08-16 an Atlanta event studio
 * was asked for its address six times and got no campaign. A city needs no
 * address and no coordinates, and for most service businesses it is also the
 * truer answer: they serve a metro, not a ring around their office.
 *
 * ⚠️ IT STAYS USABLE WITHOUT META CONNECTED. The search is a convenience that
 * attaches Meta's city key up front; with no connection the user can still add a
 * city by name and push resolves the key at launch. Refusing to accept a typed
 * city when Meta happens to be disconnected would rebuild the dead end this
 * option was added to remove.
 */
export default function CitiesPanel({ selectedCities, onAdd, onRemove, disabled }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [connected, setConnected] = useState(true);
  // Guards against a slow earlier request overwriting a newer one's results.
  const seq = useRef(0);

  useEffect(() => {
    const q = query.trim();
    // ⚠️ CLEAR THE FLAG ON THE WAY OUT TOO. Deleting back to one character used to
    // leave `searching` true forever, so the spinner span the rest of the session
    // and the "Add …" fallback could never appear again.
    if (q.length < 2) { setResults([]); setSearching(false); return undefined; }
    const mine = ++seq.current;
    // Set before the debounce, not inside it: the wait is part of what the user is
    // waiting through, and a spinner that only appears after 250ms of stillness
    // reads as a stutter rather than as progress.
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/meta/city-search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (mine !== seq.current) return;
        setResults(json.cities || []);
        setConnected(json.connected !== false);
      } catch {
        if (mine === seq.current) setResults([]);
      } finally {
        if (mine === seq.current) setSearching(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  const already = (c) =>
    selectedCities.some((s) => s.name.toLowerCase() === c.name.toLowerCase() && (s.region || "") === (c.region || ""));

  const add = (city) => {
    if (!already(city)) onAdd(city);
    setQuery("");
    setResults([]);
  };

  // Free-text fallback: no Meta connection, or a city its search doesn't return.
  const addTyped = () => {
    const name = query.trim();
    if (name) add({ name, region: "", country: "US" });
  };

  return (
    <div className="space-y-2">
      {selectedCities.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selectedCities.map((c) => (
            <button
              key={`${c.name}-${c.region || ""}`}
              type="button"
              onClick={() => onRemove(c)}
              disabled={disabled}
              className="flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium bg-plum/10 text-plum rounded-full hover:bg-plum/20 transition-colors"
            >
              {[c.name, c.region].filter(Boolean).join(", ")}
              <XMarkIcon className="w-3 h-3" />
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTyped(); } }}
          placeholder="Search cities..."
          disabled={disabled}
          aria-busy={searching}
          className="w-full pl-3 pr-8 py-1.5 text-[13px] rounded-md border border-slate/20 bg-paper text-ink placeholder:text-slate/40 focus:outline-none focus:ring-1 focus:ring-plum/30"
        />
        {searching && (
          <span
            role="status"
            aria-label="Searching cities"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-[1.5px] border-slate/25 border-t-plum motion-safe:animate-spin"
          />
        )}
      </div>

      {results.length > 0 && (
        <div className="max-h-[140px] overflow-y-auto rounded-md border border-slate/15">
          {results.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => add(c)}
              disabled={disabled || already(c)}
              className={`w-full px-3 py-1.5 text-[12px] text-left transition-colors
                ${already(c) ? "text-ink/35 cursor-default" : "text-ink/75 hover:bg-slate/10"}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}

      {query.trim().length >= 2 && !searching && results.length === 0 && (
        <button
          type="button"
          onClick={addTyped}
          disabled={disabled}
          className="text-[12px] text-plum hover:underline"
        >
          Add &ldquo;{query.trim()}&rdquo;
        </button>
      )}

      {!connected && (
        <p className="text-[11px] text-ink/50 leading-snug">
          Connect Meta for city suggestions. You can still add cities by name.
        </p>
      )}
    </div>
  );
}
