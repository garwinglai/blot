/**
 * Deterministic URL lookup for benchmark publishers.
 *
 * The funnel estimator's AI Call B returns sources as { name, year, note }
 * with no URL. To let Blot cite sources as clickable links in chat without
 * letting the LLM hallucinate URLs, we maintain an allow-listed substring
 * map and inject URLs only when a source name matches.
 *
 * Adding a publisher: append a { match: /regex/i, url, publisher } entry.
 * Order doesn't matter — first match wins, but matchers should be
 * non-overlapping. If a real source isn't in this table, the resolver
 * returns null and the LLM cites the name without a link. That's the
 * safe failure mode — never invent a URL.
 */

const KNOWN_BENCHMARK_SOURCES = [
  { match: /revealbot/i, publisher: "Revealbot", url: "https://revealbot.com/facebook-advertising-benchmarks" },
  { match: /wordstream/i, publisher: "WordStream", url: "https://www.wordstream.com/blog/ws/2017/02/28/facebook-advertising-benchmarks" },
  { match: /databox/i, publisher: "Databox", url: "https://databox.com/facebook-ads-benchmarks" },
  { match: /triple\s*whale/i, publisher: "Triple Whale", url: "https://www.triplewhale.com/state-of-dtc" },
  { match: /littledata/i, publisher: "Littledata", url: "https://www.littledata.io" },
  { match: /statista/i, publisher: "Statista", url: "https://www.statista.com" },
  { match: /shopify/i, publisher: "Shopify", url: "https://www.shopify.com/blog/ecommerce-benchmarks" },
  { match: /klaviyo/i, publisher: "Klaviyo", url: "https://www.klaviyo.com/blog/email-benchmarks" },
  { match: /hubspot/i, publisher: "HubSpot", url: "https://blog.hubspot.com/marketing/digital-marketing-benchmarks" },
  { match: /(meta|facebook)\s*business\s*help/i, publisher: "Meta Business Help Center", url: "https://www.facebook.com/business/help" },
];

/**
 * Look up a canonical URL for a benchmark source by substring match.
 * Returns null when no allow-listed publisher matches — caller surfaces
 * the source name without a link instead of fabricating one.
 *
 * @param {string} sourceName
 * @returns {string|null}
 */
export function resolveSourceUrl(sourceName) {
  if (!sourceName || typeof sourceName !== "string") return null;
  for (const entry of KNOWN_BENCHMARK_SOURCES) {
    if (entry.match.test(sourceName)) return entry.url;
  }
  return null;
}

/**
 * Enrich a sources array (objects with { name, year, note }) with a `url`
 * field where the publisher matches the allow list. Safe no-op when the
 * array is empty or non-array.
 */
export function enrichSourcesWithUrls(sources) {
  if (!Array.isArray(sources)) return sources;
  // A searched source already carries the page it was fetched from and was checked against
  // the fetched set, so it keeps that page rather than the publisher's generic link.
  return sources.map((s) =>
    s && typeof s === "object" && s.name
      ? { ...s, url: s.url || resolveSourceUrl(s.name) }
      : s,
  );
}
