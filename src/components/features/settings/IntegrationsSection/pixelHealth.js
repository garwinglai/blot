/**
 * A saved pixel's status in words and a colour, shared by the Meta card's row and
 * MetaSettingsModal so both say the same thing. `warn` is the card's short version,
 * and an active pixel shows nothing there.
 *
 * ⚠️ The status saved when the pixel was picked (computePixelStatus), not a live
 * read. Active is an event in the last 48 hours, quiet is 2 to 7 days.
 */
const HEALTH = {
  active: { dot: "bg-sage", label: "Active", warn: null },
  stale: { dot: "bg-amber", label: "No events in 2+ days", warn: "Pixel quiet", tone: "text-amber-deep" },
  cold_start: { dot: "bg-amber", label: "Not firing", warn: "Pixel not firing", tone: "text-amber-deep" },
  missing: { dot: "bg-apricot", label: null, warn: "No pixel", tone: "text-apricot-deep" },
};

// A pixel saved without a status says nothing rather than guess.
const UNKNOWN = { dot: "bg-slate/40", label: null, warn: null };

export function pixelHealth(metadata) {
  if (!metadata?.pixel_id) return HEALTH.missing;
  return HEALTH[metadata.pixel_status] || UNKNOWN;
}
