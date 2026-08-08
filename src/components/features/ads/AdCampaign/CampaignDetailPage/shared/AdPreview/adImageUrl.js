/**
 * Get higher resolution URL for Meta CDN images
 */
export function getHighResUrl(url) {
  if (!url) return null;
  try {
    const urlObj = new URL(url);
    if (urlObj.hostname.includes("fbcdn") || urlObj.hostname.includes("facebook")) {
      urlObj.searchParams.set("width", "600");
      urlObj.searchParams.set("height", "600");
      return urlObj.toString();
    }
    return url;
  } catch {
    return url;
  }
}

/**
 * Identity key for a Meta creative image. The CDN signs every URL with rotating
 * query params, so the raw URL never matches itself twice — saving the same ad
 * tomorrow would pile up a duplicate. The path alone is stable per image, so
 * that's what we hand the library as source_url for its dedup check.
 */
export function canonicalSourceUrl(url) {
  if (!url) return null;
  try {
    const urlObj = new URL(url);
    return `${urlObj.origin}${urlObj.pathname}`;
  } catch {
    return url;
  }
}
