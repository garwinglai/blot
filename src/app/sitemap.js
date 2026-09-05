import { getPublishedBlogs } from "@/services/notion";
import { APPLY_IS_LIVE, APPLY_PATH } from "@/content/apply";

/**
 * /sitemap.xml
 *
 * ⚠️ THE SITE HAD NEITHER A SITEMAP NOR A robots.txt UNTIL NOW. Crawlers found
 * pages by following links or not at all, which particularly hurt /blog and
 * /tools — the two surfaces built to be found by strangers, and the two whose
 * URLs appear nowhere except inside a client-rendered nav dropdown.
 *
 * ⚠️ MARKETING SURFACES ONLY. Everything behind auth is excluded here AND
 * disallowed in robots.js, and the two lists have to agree. A signed-out crawler
 * hitting /home gets middleware's redirect to the landing page, so indexing it
 * would file a duplicate of "/" under the wrong URL.
 *
 * ⚠️ /signup IS DELIBERATELY ABSENT. It redirects to /start for anyone without a
 * lead cookie, which every crawler is, so listing it would submit a URL that is
 * a guaranteed redirect. /start is the real entry point and is listed instead.
 *
 * ⚠️ revalidate MATCHES /blog's, AND IT HAS TO BE SET EXPLICITLY. Next prerenders
 * this file statically even though it awaits Notion, so without a revalidate the
 * blog list is frozen at whatever was published on the day of the last deploy —
 * every post written afterwards is missing from the sitemap until someone happens
 * to ship. One hour is the same window app/blog/[slug]/page.jsx already uses, so
 * a new post reaches the sitemap and the blog itself at the same time.
 */
export const revalidate = 3600;

const BASE = "https://www.blot.dev";

/**
 * The fixed pages, with the priorities meaning what they are supposed to mean:
 * a RELATIVE ranking of our own URLs against each other, not a request for
 * ranking. /apply sits just under the homepage because it is the page we are
 * about to point paid traffic and inbound links at.
 */
const STATIC_ROUTES = [
  { path: "/", priority: 1.0, changeFrequency: "weekly" },
  /**
   * ⚠️ THE GIVEAWAY ONLY APPEARS ONCE IT IS LAUNCHED. A sitemap entry is an
   * active submission to Google, not a passive link, so leaving /apply in here
   * while it is hidden from the footer would get it crawled and indexed anyway —
   * the page would be unlaunched everywhere except in search results, which is
   * the one place that matters. Flip APPLY_IS_LIVE in content/apply.js.
   */
  ...(APPLY_IS_LIVE ? [{ path: APPLY_PATH, priority: 0.9, changeFrequency: "weekly" }] : []),
  { path: "/tools", priority: 0.8, changeFrequency: "monthly" },
  { path: "/tools/landing-page", priority: 0.7, changeFrequency: "monthly" },
  { path: "/tools/ad", priority: 0.7, changeFrequency: "monthly" },
  { path: "/tools/campaign", priority: 0.7, changeFrequency: "monthly" },
  { path: "/blog", priority: 0.7, changeFrequency: "weekly" },
  { path: "/start", priority: 0.6, changeFrequency: "monthly" },
  { path: "/privacy", priority: 0.2, changeFrequency: "yearly" },
  { path: "/terms", priority: 0.2, changeFrequency: "yearly" },
];

export default async function sitemap() {
  const now = new Date();

  const staticEntries = STATIC_ROUTES.map(({ path, priority, changeFrequency }) => ({
    url: `${BASE}${path}`,
    lastModified: now,
    changeFrequency,
    priority,
  }));

  /**
   * ⚠️ A NOTION OUTAGE MUST NOT TAKE THE SITEMAP DOWN WITH IT. This is a network
   * call to a third party inside a file that every crawler requests, and an
   * unhandled throw here serves a 500 for the whole sitemap — losing the ten
   * static URLs above as well as the posts. Degrade to the static list instead:
   * a sitemap missing its blog posts for an hour is a far smaller problem than no
   * sitemap at all.
   */
  let blogEntries = [];
  try {
    const posts = await getPublishedBlogs();
    blogEntries = posts
      .filter((post) => post.slug)
      .map((post) => ({
        url: `${BASE}/blog/${post.slug}`,
        // Notion's Updated Date where the author set one, published date
        // otherwise. ⚠️ Never `now` as a fallback: a lastModified that changes on
        // every crawl of a post nobody has touched teaches Google to stop
        // believing the field, on every URL in the file.
        lastModified: post.updatedDate || post.publishedDate || undefined,
        changeFrequency: "monthly",
        priority: 0.6,
      }));
  } catch (error) {
    console.warn("[sitemap] blog posts unavailable, serving static routes only:", error.message);
  }

  return [...staticEntries, ...blogEntries];
}
