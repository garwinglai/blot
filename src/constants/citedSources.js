/**
 * The references a finding is allowed to cite, by key.
 *
 * ⚠️ AN ALLOWLIST, NOT FREE TEXT, AND THAT IS THE WHOLE POINT. A model-typed URL is WORSE than an
 * uncited statistic: it looks verified until the owner clicks it and lands on a 404, and by then the
 * damage is to everything else in the report. Models invent citations fluently and confidently.
 *
 * So Blot names a key and we own the link. Anything outside this map renders as plain text with no
 * link — which, combined with the ban on inventing rates, means a number it cannot cite is a number
 * it cannot state.
 *
 * Deliberately small. These are the pages the speed thresholds already come from, so they are facts
 * Blot is genuinely working from rather than decoration. Add to it when there is a real source we
 * have checked, never to let a finding through.
 *
 * ⚠️ PLAIN DATA IN ITS OWN FILE BECAUSE BOTH SIDES NEED IT. The schema and the prompt read it on the
 * server; the card that draws the tag reads it in the browser. It sat next to the analysis brief
 * first, which reaches sharp through two imports — one client component away from bundling a native
 * module into the panel.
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
