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
