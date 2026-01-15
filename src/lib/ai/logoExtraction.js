/**
 * Logo extraction utilities for brand analysis
 */

/**
 * Extract logo URL from HTML content
 * Prioritizes logos with header-related class names to avoid customer/partner logos
 */
export function extractLogoUrl(html, baseUrl) {
  if (!html) return null;

  // Helper to extract src from an img tag
  // Handles both single and double quotes
  const extractSrc = (imgTag) => {
    const srcMatch = imgTag.match(/src=["']([^"']+)["']/i);
    return srcMatch?.[1] || null;
  };

  // Helper to resolve relative URLs
  const resolveUrl = (url) => {
    if (!url || url.startsWith("http")) return url;
    try {
      const base = new URL(baseUrl);
      if (url.startsWith("//")) return `${base.protocol}${url}`;
      if (url.startsWith("/")) return `${base.origin}${url}`;
      return `${base.origin}/${url}`;
    } catch {
      return null;
    }
  };

  // Get all img tags
  const imgTags = html.match(/<img[^>]+>/gi) || [];

  // 1. BEST: Look for img with "header" AND "logo" in class/attributes
  for (const tag of imgTags) {
    if (/header/i.test(tag) && /logo/i.test(tag)) {
      const src = extractSrc(tag);
      if (src) return resolveUrl(src);
    }
  }

  // 2. Look for img with "site-logo" or "brand-logo" or "main-logo" pattern
  for (const tag of imgTags) {
    if (/(?:site|brand|main|navbar|nav)[-_]?logo/i.test(tag)) {
      const src = extractSrc(tag);
      if (src) return resolveUrl(src);
    }
  }

  // 3. Apple touch icon (often a good logo, defined in <head>)
  const linkTags = html.match(/<link[^>]+>/gi) || [];
  for (const tag of linkTags) {
    if (/apple-touch-icon/i.test(tag)) {
      const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
      if (hrefMatch?.[1]) return resolveUrl(hrefMatch[1]);
    }
  }

  // 4. Favicon (good fallback)
  for (const tag of linkTags) {
    if (/rel=["'](?:shortcut )?icon["']/i.test(tag)) {
      const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
      if (hrefMatch?.[1]) return resolveUrl(hrefMatch[1]);
    }
  }

  // 5. Any img with just "logo" in class (less reliable)
  for (const tag of imgTags) {
    if (/class=["'][^"']*logo[^"']*["']/i.test(tag)) {
      const src = extractSrc(tag);
      if (src) return resolveUrl(src);
    }
  }

  return null;
}
