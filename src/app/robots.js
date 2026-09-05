import { GUARDED_PREFIXES } from "@/lib/utils/guardedRoutes";

/**
 * /robots.txt
 *
 * ⚠️ THE DISALLOW LIST IS DERIVED FROM GUARDED_PREFIXES, NOT RETYPED. That array
 * is the single definition of "needs a signed-in user" and middleware already
 * reads it. A hand-written copy here would drift the first time a route is added,
 * and the failure is silent: a new authenticated section quietly starts being
 * crawled, and every URL in it returns middleware's redirect to the landing page,
 * so Google files a pile of duplicate homepages under paths that do not exist.
 *
 * ⚠️ DISALLOW IS A CRAWL INSTRUCTION, NOT A SECURITY CONTROL, and nothing here is
 * relied on for access. Every path listed is already behind middleware. This only
 * saves crawl budget and stops the duplicate-content problem above.
 *
 * ⚠️ /api IS DISALLOWED BUT /api/og-STYLE IMAGE ROUTES ARE NOT AFFECTED, because
 * the social cards are Next file conventions (opengraph-image.js) served from the
 * page's own path rather than from /api. If an image route is ever moved under
 * /api, this rule would make every share card uncrawlable and every card would
 * silently stop rendering in previews.
 */

const BASE = "https://www.blot.dev";

export default function robots() {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          /**
           * Everything requiring a session. Derived, never retyped.
           *
           * ⚠️ TWO PATTERNS PER PREFIX, AND BOTH ARE LOAD-BEARING. `/ads/` alone
           * does not block `/ads` itself, and a bare `/ads` blocks any future
           * marketing route that merely STARTS with it — `/ads-guide` would
           * vanish from search and nobody would connect the two. The `$` anchors
           * an exact match and the trailing slash takes the section under it,
           * which is precisely the "exact or on a segment boundary" rule
           * isGuarded applies. Google and Bing both support `$`.
           */
          ...GUARDED_PREFIXES.flatMap((prefix) => [`${prefix}$`, `${prefix}/`]),
          // The API surface. Nothing under it renders a page for a reader.
          "/api/",
          // OAuth landing points. Both carry one-time codes in the query string,
          // and a crawler following one burns it.
          "/auth/",
          "/oauth-callback",
          // Free-tool report links. Each is a single-use token in a URL that was
          // emailed to one person, and opening one can spend money.
          "/tools/r/",
        ],
      },
    ],
    sitemap: `${BASE}/sitemap.xml`,
    host: BASE,
  };
}
