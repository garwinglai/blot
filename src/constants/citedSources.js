/**
 * The references a finding is allowed to cite, by key.
 *
 * ⚠️ An allowlist, not free text. A model-typed URL is worse than an uncited
 * statistic: it looks verified until the owner clicks it and lands on a 404.
 * Blot names a key and we own the link; anything outside this map renders as
 * plain text with no link, so a number it cannot cite is a number it cannot
 * state.
 *
 * Deliberately small. These are the pages the speed thresholds already come
 * from, so they are facts Blot is genuinely working from. Add to it only when
 * there is a real, checked source, never to let a finding through.
 *
 * ⚠️ Plain data in its own file because both sides need it: the schema and
 * prompt read it on the server, the card that draws the tag reads it in the
 * browser. Keeping it out of files that pull in server-only modules keeps it
 * safe to import from a client component.
 */

export const CITED_SOURCES = {
  lcp: {
    label: "web.dev",
    title: "Largest Contentful Paint",
    url: "https://web.dev/articles/lcp",
  },
  core_web_vitals: {
    label: "web.dev",
    title: "Core Web Vitals",
    url: "https://web.dev/articles/vitals",
  },
  page_speed_ux: {
    label: "web.dev",
    title: "Why speed matters",
    url: "https://web.dev/learn/performance/why-speed-matters",
  },
};

/** The reference for a key, or null. Unknown keys render without a link rather than throwing. */
export function citedSource(key) {
  return CITED_SOURCES[key] || null;
}

/** The keys, for the prompt — so the model is offered what exists rather than guessing at names. */
export const CITED_SOURCE_KEYS = Object.keys(CITED_SOURCES);
