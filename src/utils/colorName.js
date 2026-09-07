"use client";

import { useEffect, useState } from "react";

// The arithmetic lives next door and has no dependencies. Re-exported here so
// the existing import sites keep working; new code should reach for
// @/utils/colorMath directly.
export { hexToRgb, formatRgb, isLightColor, migrateColors } from "./colorMath";

/**
 * Naming a colour, without paying for the dictionary up front.
 *
 * ⚠️ THIS FILE USED TO IMPORT `color-name-list` AT THE TOP AND BUILD ITS INDEX AT
 * MODULE LOAD. That is 30,044 named colours: a 287 KB gzipped chunk, plus a 30k
 * key reduce and a nearest-colour index built synchronously — ~60ms of main
 * thread measured in node on an M-series Mac, more in a browser on a laptop.
 * Every importer paid all of it, including the two that only wanted `hexToRgb`.
 * It was the single largest chunk in the app, and it was on the Brand panel's
 * open path.
 *
 * Now the dictionary is fetched on demand and cached for the page's lifetime. A
 * swatch paints on the first frame with its hex; the name arrives a beat later.
 */

let namePromise = null;
let lookup = null; // resolved (hex) => name, once the dictionary has landed

function loadLookup() {
  if (lookup) return Promise.resolve(lookup);
  if (!namePromise) {
    namePromise = Promise.all([
      import("color-name-list"),
      import("nearest-color"),
    ])
      .then(([{ colornames }, nearestColorModule]) => {
        const nearestColor = nearestColorModule.default || nearestColorModule;
        const colors = {};
        for (const { name, hex } of colornames) colors[name] = hex;
        lookup = nearestColor.from(colors);
        return lookup;
      })
      .catch(() => {
        // A failed dictionary must not break the swatch. Fall back to a resolver
        // that names nothing, so callers show the hex and move on.
        lookup = () => null;
        return lookup;
      });
  }
  return namePromise;
}

/**
 * The closest name for a hex value. Resolves once the dictionary has loaded.
 *
 * @param {string} hex - Hex color (with or without #)
 * @returns {Promise<string>} Color name like "Electric Violet"
 */
export async function getColorName(hex) {
  if (!hex) return "Unknown";
  const nearest = await loadLookup();
  return nearest(hex)?.name || "Unknown";
}

/**
 * The name for a hex, for rendering. `null` until the dictionary lands, which is
 * the caller's cue to show the hex instead — never a spinner, and never a layout
 * shift: the hex occupies the same line the name will.
 *
 * @param {string} hex
 * @returns {string|null}
 */
export function useColorName(hex) {
  const [name, setName] = useState(() => (hex && lookup ? lookup(hex)?.name || null : null));

  useEffect(() => {
    if (!hex) {
      setName(null);
      return undefined;
    }
    // Already warm: name it synchronously so a second tile never flashes a hex.
    if (lookup) {
      setName(lookup(hex)?.name || null);
      return undefined;
    }
    let cancelled = false;
    loadLookup().then((nearest) => {
      if (!cancelled) setName(nearest(hex)?.name || null);
    });
    return () => { cancelled = true; };
  }, [hex]);

  return name;
}
