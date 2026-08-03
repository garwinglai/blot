"use client";

import { useState, useEffect, useCallback } from "react";

/**
 * The composer's per-category model choice, remembered across sessions.
 *
 * THREE states per category, and the third is the reason this exists:
 *   unset            — never touched. Follows the product default (Auto).
 *   "auto"           — the user deliberately chose Auto.
 *   "<model-id>"     — pinned to one model.
 *
 * Only `unset` may be re-defaulted when the product default changes. A user who
 * picked a model keeps it, and a user who deliberately turned Auto on is not
 * treated as "hasn't decided". Before this, all six values were plain useState —
 * every refresh silently reverted the user's pick.
 *
 * DEFAULT_AUTO_ON is the safety net on flipping the default: set
 * NEXT_PUBLIC_AUTO_MODELS_DEFAULT_ON=false to put every untouched user back on a
 * pinned model without a deploy. Users who already chose are unaffected either way.
 */

const STORAGE_KEY = "blot.modelPrefs.v1";

export const DEFAULT_AUTO_ON = process.env.NEXT_PUBLIC_AUTO_MODELS_DEFAULT_ON !== "false";

/** The model each category falls back to when Auto is OFF and nothing is pinned. */
const FALLBACK_MODEL = { chat: "claude-sonnet", image: "nanobanana", video: "seedance" };

const read = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

export function useModelPreferences() {
  // Starts empty on purpose: localStorage does not exist during SSR, so reading
  // it in the initializer would desync the server and client renders. Hydrate on
  // mount instead — the dropdown is closed on first paint, so nothing flickers.
  const [prefs, setPrefs] = useState({});

  useEffect(() => setPrefs(read()), []);

  const write = useCallback((next) => {
    setPrefs(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Private browsing / quota. The choice still holds for this session.
    }
  }, []);

  /** Pin a model. Choosing one explicitly is also what turns Auto off. */
  const setModel = useCallback(
    (category, modelId) => write({ ...prefs, [category]: modelId }),
    [prefs, write],
  );

  const toggleAuto = useCallback(
    (category) => {
      const on = (prefs[category] ?? (DEFAULT_AUTO_ON ? "auto" : null)) === "auto";
      // Turning Auto OFF falls back to whatever they had pinned before, or the
      // category default if they never pinned anything.
      write({ ...prefs, [category]: on ? FALLBACK_MODEL[category] : "auto" });
    },
    [prefs, write],
  );

  /** Resolve one category to what the UI renders and what the request sends. */
  const selectionFor = useCallback(
    (category) => {
      const stored = prefs[category] ?? (DEFAULT_AUTO_ON ? "auto" : FALLBACK_MODEL[category]);
      return stored === "auto"
        ? { auto: true, model: FALLBACK_MODEL[category] }
        : { auto: false, model: stored || FALLBACK_MODEL[category] };
    },
    [prefs],
  );

  /** What to put in the request body: "auto", or the pinned model id. */
  const wireValue = useCallback(
    (category) => {
      const s = selectionFor(category);
      return s.auto ? "auto" : s.model;
    },
    [selectionFor],
  );

  return { selectionFor, wireValue, setModel, toggleAuto };
}
