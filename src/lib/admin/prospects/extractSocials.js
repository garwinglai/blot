/**
 * Pull a business's own social profiles out of their website HTML.
 *
 * Measured 2026-09-02 on 14 live advertisers: Instagram ~57%, TikTok ~36%,
 * LinkedIn ~14%, at zero API cost (a plain fetch). That beats every paid route
 * for TikTok and LinkedIn, which have no usable search-by-business-name at all.
 *
 * ⚠️ TWO WAYS THIS SILENTLY RETURNS SOMEBODY ELSE'S ACCOUNT, both seen live:
 *
 *   1. SHARE BUTTONS. Nearly every site has "share this on LinkedIn/TikTok",
 *      and those hrefs sit in the same footer as the real profile links. A naive
 *      /linkedin\.com\/(.+)/ grabs `sharing/share-offsite` or `shareArticle` and
 *      calls it the company page. Matching only the PROFILE shapes (/company/,
 *      /in/, /@handle) is what separates them.
 *   2. PLATFORM STATIC ASSETS. Facebook's embedded widgets load scripts from
 *      instagram.com, so 2 of my 14 test sites "had" the handle `rsrc.php`.
 *      That is why RESERVED is checked rather than trusting the regex.
 *
 * Both failures produce a live link to a real page, which nobody double-checks.
 */

/** Path segments that are never a profile name. */
const RESERVED = new Set([
  "p", "reel", "reels", "tv", "stories", "explore", "accounts", "_u", "share",
  "sharer", "embed", "legal", "about", "developer", "directory", "web", "static",
  "rsrc.php", "help", "privacy", "terms", "login", "signup", "home", "feed",
  "pulse", "posts", "jobs", "school", "showcase", "tag", "music", "discover",
  "foryou", "live", "upload", "search", "trending", "channel", "video",
]);

const PATTERNS = {
  // Profile only: instagram.com/<handle>, optionally with a trailing slash.
  instagram: /(?:https?:)?\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{2,30})(?=[/?"'\s]|$)/gi,
  // TikTok profiles are always @-prefixed, which excludes every share url.
  tiktok: /(?:https?:)?\/\/(?:www\.)?tiktok\.com\/@([A-Za-z0-9._]{2,24})(?=[/?"'\s]|$)/gi,
  // ⚠️ ONLY /company/ AND /in/. `sharing/share-offsite` and `shareArticle` are
  // share widgets and match neither.
  linkedin: /(?:https?:)?\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(company|in)\/([A-Za-z0-9\-_%.]{2,60})(?=[/?"'\s]|$)/gi,
};

function firstValid(html, platform) {
  const re = new RegExp(PATTERNS[platform].source, "gi");
  let m;
  while ((m = re.exec(html)) !== null) {
    // LinkedIn captures the kind in group 1 and the slug in group 2.
    const value = platform === "linkedin" ? `${m[1]}/${m[2]}` : m[1];
    const leaf = platform === "linkedin" ? m[2] : m[1];
    if (RESERVED.has(leaf.toLowerCase())) continue;
    // A handle that is only digits is almost always an id in a tracking url.
    if (/^\d+$/.test(leaf)) continue;
    return platform === "linkedin" ? value : leaf.toLowerCase();
  }
  return null;
}

/**
 * @param {string} html — the page source
 * @returns {{instagram: string|null, tiktok: string|null, linkedin: string|null}}
 *   Instagram/TikTok are bare handles; LinkedIn is "company/<slug>" or "in/<slug>"
 *   so the link can be rebuilt without guessing which kind of profile it is.
 */
export function extractSocials(html = "") {
  if (typeof html !== "string" || !html) {
    return { instagram: null, tiktok: null, linkedin: null };
  }
  return {
    instagram: firstValid(html, "instagram"),
    tiktok: firstValid(html, "tiktok"),
    linkedin: firstValid(html, "linkedin"),
  };
}
