/**
 * Pixel resolution — match a Meta pixel to a landing page URL.
 *
 * At plan generation and pre-launch, Blot needs to know which pixel
 * tracks events on the user's landing page. This module resolves that:
 *   1. Extract domain from landing page URL
 *   2. Match against all pixels on the ad account
 *   3. Prefer most recently active if multiple match
 *
 * Pixel names often contain the domain (e.g., "acme.com pixel") but
 * this isn't guaranteed. When no name match is found, fall back to
 * the most recently fired pixel on the account.
 *
 * @see Meta: An ad account can have multiple pixels
 * @see Meta: last_fired_time indicates the pixel is installed and working
 */

/**
 * Extract root domain from a URL for matching.
 * "https://www.acme.com/products/hat" → "acme.com"
 * @param {string} url
 * @returns {string|null}
 */
export function extractDomain(url) {
  if (!url) return null;
  try {
    const hostname = new URL(url).hostname;
    // Strip www. prefix
    return hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Resolve the best pixel for a landing page URL.
 *
 * Priority:
 *   1. Pixel whose name contains the landing page domain + most recently active
 *   2. Most recently active pixel on the account (fallback)
 *   3. Any pixel (if none have fired)
 *   4. null (no pixels on account)
 *
 * @param {Array<{id: string, name: string, last_fired_time: string|null}>} pixels
 * @param {string|null} landingPageUrl
 * @returns {{ pixel: {id, name, last_fired_time}|null, matchType: "domain"|"recent"|"any"|"none", domain: string|null }}
 */
export function resolvePixel(pixels, landingPageUrl) {
  if (!pixels || pixels.length === 0) {
    return { pixel: null, matchType: "none", domain: null };
  }

  const domain = extractDomain(landingPageUrl);

  // Sort by most recently fired first (unfired at end)
  const sorted = [...pixels].sort((a, b) => {
    if (!a.last_fired_time && !b.last_fired_time) return 0;
    if (!a.last_fired_time) return 1;
    if (!b.last_fired_time) return -1;
    return new Date(b.last_fired_time) - new Date(a.last_fired_time);
  });

  // Try domain match in pixel name
  if (domain) {
    const domainMatches = sorted.filter((p) =>
      p.name && p.name.toLowerCase().includes(domain)
    );
    if (domainMatches.length > 0) {
      return { pixel: domainMatches[0], matchType: "domain", domain };
    }
  }

  // Fallback: most recently active
  const recentlyFired = sorted.filter((p) => p.last_fired_time);
  if (recentlyFired.length > 0) {
    return { pixel: recentlyFired[0], matchType: "recent", domain };
  }

  // Last resort: any pixel
  return { pixel: sorted[0], matchType: "any", domain };
}

/**
 * Check if a resolved pixel is healthy enough for a Sales campaign.
 * @param {{ pixel, matchType }} resolution - From resolvePixel()
 * @param {Function} computeStatus - computePixelStatus(last_fired_time)
 * @returns {{ healthy: boolean, status: string, reason: string|null }}
 */
export function checkPixelHealth(resolution, computeStatus) {
  if (!resolution.pixel) {
    return { healthy: false, status: "missing", reason: "No pixel found on this ad account." };
  }

  const status = computeStatus(resolution.pixel.last_fired_time);

  if (status === "active") {
    return { healthy: true, status, reason: null };
  }

  if (status === "stale") {
    return {
      healthy: false,
      status,
      reason: `Pixel "${resolution.pixel.name}" last fired over 48 hours ago. It may not be installed correctly on your website.`,
    };
  }

  // cold_start
  return {
    healthy: false,
    status,
    reason: `Pixel "${resolution.pixel.name}" has never fired. Install it on your website before launching a Sales campaign.`,
  };
}
