/**
 * What every free tool asks for, and what counts as a valid answer.
 *
 * ⚠️ PURE AND DEPENDENCY-FREE, WHICH IS WHY IT LIVES HERE. Both the form and the
 * API route validate against these exact functions. A second, subtly different
 * validator on one side is not a style problem: if the client is stricter, a
 * working address is refused in the form; if it is looser, the visitor gets a
 * spinner and a failure instead of a sentence telling them what to fix. Same
 * reasoning as lib/utils/webUrl.js, which this builds on.
 */

import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { isBlockedUrl } from "@/lib/utils/ssrf";

/**
 * The three tools, in the order they are offered.
 *
 * One catalog, read by the nav dropdown, the index page, the forms, the report
 * page and both emails. The alternative is the tool's name living in six files
 * and drifting in five of them.
 */
export const TOOL_CATALOG = [
  {
    key: "landing_page",
    slug: "landing-page",
    /**
     * ⚠️ THE THREE NAMES ARE DELIBERATELY PARALLEL: "Analyze X". They sit
     * together in a dropdown and on one index page, and three differently-shaped
     * names ("teardown", "review", "diagnosis") made a visitor read them as three
     * unrelated products rather than one capability pointed at three things.
     * The verb also matches the button, so the menu says what the page does.
     *
     * ⚠️ "Analyze", NOT "Analyse". The app is consistently US spelling —
     * 88 uses of Analyz*, none of Analys* — and a nav item is the worst possible
     * place to break that.
     *
     * The BLURB is where the specifics live. A name that tries to carry both ends
     * up as neither.
     */
    name: "Analyze landing page",
    /**
     * ⚠️ THE SUBJECT LINE IS DELIVERY, NOT A LABEL. It used to read "Your
     * landing page analysis: acme.com" — a filing-cabinet title, competing in an
     * inbox against senders who sound like a person handing something over.
     * "Here's your ..." says the work is done and attached.
     *
     * ⚠️ THE BRAND GOES LAST, AFTER THE COLON. It survives Gmail's truncation on
     * a phone the way a prefix does not, and the promise gets the opening words.
     */
    emailSubject: "Here's your landing page analysis: Blot",
    blurb: "Point Blot at the product or service page your ads land on. It reads it on a phone and a desktop and tells you what is costing you sales.",
    cta: "Read my page",
  },
  {
    key: "ad",
    slug: "ad",
    name: "Analyze ad",
    emailSubject: "Here's your ad analysis: Blot",
    blurb: "Drop in an ad. Blot judges the hook, the hierarchy and whether it survives a muted scroll.",
    cta: "Review my ad",
  },
  {
    key: "campaign",
    slug: "campaign",
    name: "Analyze campaign",
    emailSubject: "Here's your campaign analysis: Blot",
    blurb: "Your numbers in, an agency-grade read out: where the funnel leaks and what to change.",
    cta: "Diagnose my campaign",
  },
];

export const TOOL_BY_KEY = Object.fromEntries(TOOL_CATALOG.map((t) => [t.key, t]));
export const TOOL_BY_SLUG = Object.fromEntries(TOOL_CATALOG.map((t) => [t.slug, t]));

/**
 * The objectives an owner can pick, in plain language.
 *
 * ⚠️ KEYS MIRROR OBJECTIVE_PROFILES AND A TEST HOLDS THEM TOGETHER. They are
 * duplicated rather than imported because that module reaches into the Meta
 * result-event tables and this one has to be importable from a client component.
 * intake.test.js asserts every key here exists there, so drift fails a test
 * rather than producing an analysis graded against a profile that does not exist.
 *
 * ⚠️ THE OBJECTIVE IS NOT A FORMALITY ON ANY OF THE THREE TOOLS. It decides what
 * "good" means. An awareness ad judged as a sales ad gets told off for a missing
 * price it was never supposed to carry.
 *
 * ⚠️ `hint` IS PROMPT COPY NOW, NOT UI COPY. The form shows the labels alone —
 * these are Meta's own objective names and the reader already buys Meta traffic,
 * so explaining them reads as condescension. The hints survive because
 * critiqueAdCreative states the job to the MODEL in words, and there the sentence
 * is doing real work. Do not put them back on screen.
 */
export const OBJECTIVE_OPTIONS = [
  { value: "sales", label: "Sales", hint: "People buy on my website" },
  { value: "leads", label: "Leads", hint: "People fill in a form or book a call" },
  { value: "traffic", label: "Traffic", hint: "Get people onto the page" },
  { value: "engagement", label: "Engagement", hint: "Likes, comments, messages, video views" },
  { value: "awareness", label: "Awareness", hint: "Reach as many of the right people as possible" },
  { value: "app", label: "App installs", hint: "People install my app" },
];

export const OBJECTIVE_KEYS = OBJECTIVE_OPTIONS.map((o) => o.value);

/**
 * Permissive on purpose.
 *
 * A strict pattern rejects addresses that genuinely work — plus-tags, new TLDs,
 * unicode locals — and the cost of being wrong is refusing a real lead. The only
 * thing we do with this is write to it, and the address proves itself the first
 * time we send. Identical rule to the pre-signup lead route, on purpose.
 */
export function validEmail(value) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.length <= 320;
}

/**
 * Normalize a typed website into something safe to open, or explain why not.
 *
 * Returns `{ url }` or `{ error }` — a message written for the person who typed
 * it, not a code the caller has to translate.
 */
export function validateWebsite(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return { error: "Enter your website, like acme.com." };

  const url = normalizeWebUrl(raw);
  if (!isWebUrl(url)) return { error: "That does not look like a web address. Try something like acme.com." };
  // ⚠️ SSRF, AND IT MATTERS MORE HERE THAN ALMOST ANYWHERE. This URL is handed to
  // a server-side fetcher on a public, unauthenticated endpoint, so without this
  // anyone could point our infrastructure at an internal address and read the
  // response back out of the analysis.
  if (isBlockedUrl(url)) return { error: "That address is not reachable from the public internet." };

  return { url };
}

/**
 * How long to wait on a reachability check before deciding the site is fine.
 *
 * ⚠️ A TIMEOUT IS A PASS, NOT A FAILURE. This check exists to catch typos
 * ("acme.con"), not to police slow origins. Plenty of real sites behind a cold
 * CDN take longer than this, and refusing a paying customer's real website
 * because their host was napping is a far worse error than letting one dead
 * address through to a scrape that will report it as dead anyway.
 */
export const REACHABILITY_TIMEOUT_MS = 4000;

/**
 * Does anything at all answer at this address. Server-side only.
 *
 * HEAD first because it is free, then GET, because a surprising number of real
 * sites (and most WAFs) refuse HEAD with a 405 while serving GET perfectly well.
 * `redirect: "follow"` is what makes a bare apex that 301s to www pass.
 */
export async function isReachable(url) {
  const attempt = async (method) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REACHABILITY_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method,
        redirect: "follow",
        signal: controller.signal,
        // Some origins serve a bot challenge to an unrecognized agent and a 200
        // to anything that looks like a browser. We only care that something is
        // there, so we ask the way a browser would.
        headers: { "user-agent": "Mozilla/5.0 (compatible; BlotFreeTools/1.0; +https://blot.dev)" },
      });
      return res.status < 400 || res.status === 403 || res.status === 405;
    } catch {
      return null; // could not tell
    } finally {
      clearTimeout(timer);
    }
  };

  const head = await attempt("HEAD");
  if (head === true) return true;
  const get = await attempt("GET");
  // null (timeout, DNS hiccup, aborted) reads as reachable. See the note above.
  return get === null ? true : get;
}
