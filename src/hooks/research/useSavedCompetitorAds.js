import useSWR from "swr";

/**
 * Read a response body as JSON without assuming it IS JSON. Any non-JSON
 * response (an HTML error page, an empty 405 body, a proxy error) otherwise
 * surfaces as "Unexpected token '<'", which hides the status that actually
 * explains the failure. Returns null when the body isn't JSON.
 */
async function readJson(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Throw a message that names the real HTTP status when the body can't explain it. */
async function throwHttpError(res, fallback) {
  const data = await readJson(res);
  throw new Error(data?.error || `${fallback} (HTTP ${res.status})`);
}

const fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) await throwHttpError(res, "Failed to load saved ads");
  return (await readJson(res)) || { ads: [] };
};

/**
 * SWR hook for the current user's saved competitor ads. Returns ads sorted
 * by saved_at desc; the `savedIds` Set is convenient for "is this ad saved?"
 * checks in search-result lists.
 */
export function useSavedCompetitorAds() {
  const { data, error, isLoading, mutate } = useSWR("/api/research/saved", fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5000,
  });

  const ads = data?.ads || [];
  const savedIds = new Set(ads.map((a) => a.meta_ad_id));

  return {
    ads,
    savedIds,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

/**
 * Save an ad. Idempotent — saving an already-saved ad returns the existing row.
 * Returns the saved row so callers can populate their cache optimistically.
 */
export async function saveCompetitorAd({ meta_ad_id, search_term, ad_data }) {
  const res = await fetch("/api/research/saved", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meta_ad_id, search_term, ad_data }),
  });
  if (!res.ok) await throwHttpError(res, "Failed to save ad");
  const body = await readJson(res);
  // `mirrored` says whether the ad also landed in the asset library. The panel
  // confirms "Saved to assets" on the click, before this resolves, so it needs a
  // way to know when that claim did not come true. Attached non-enumerably so it
  // rides along without becoming part of the cached row's shape.
  const ad = body?.ad;
  if (ad) Object.defineProperty(ad, "__mirrored", { value: body?.mirrored !== false, enumerable: false });
  return ad;
}

/**
 * Unsave by row id (the saved_competitor_ads.id, not the meta ad id).
 *
 * The id must be a persisted row id. A row saved moments ago still carries the
 * `optimistic-` placeholder id until its POST resolves; sending that would hit
 * the API with a non-uuid and fail on a Postgres type error. Bail loudly instead
 * — the caller's rollback then restores the row rather than losing it.
 */
export async function unsaveCompetitorAd(id) {
  if (!id || typeof id !== "string" || id.startsWith("optimistic-")) {
    throw new Error("That ad is still saving. Give it a second and try again.");
  }
  const res = await fetch(`/api/research/saved/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) await throwHttpError(res, "Failed to unsave ad");
}
