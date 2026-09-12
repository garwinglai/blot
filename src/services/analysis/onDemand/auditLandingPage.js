/**
 * The standalone landing-page read — the Landing Page panel's one job.
 *
 * Blot already opens pages in four places, but always as a step inside something else: before a
 * campaign launches, when a leak needs explaining, and from the two in-chat inspect tools. This is
 * the surface where reading the page IS the point, and it differs from the others in exactly one
 * way: the owner came here specifically to look, so this is the read that pays for eyes.
 *
 * ⚠️ VISION FIRST, BOTH VIEWPORTS, EVERY SECTION — the OPPOSITE trade to the pre-launch check.
 * That one is text-first on purpose, because layout advice arriving with the owner's thumb over
 * the Launch button teaches them to skim the channel. Here the layout advice is the product.
 *
 * ⚠️ THE STANDARD IS NOT DEFINED HERE. buildPageAnalysisBrief owns what it means to read a page
 * professionally, and every surface reads against it, so one URL cannot come back "fine" from one
 * and carrying five problems from another. This file only supplies the SITUATION (the owner asked)
 * and the CONTEXT (what they sell, what they're optimizing for) — never a second opinion on how.
 *
 * ⚠️ RANKING IS THE MODEL'S JOB, NOT A FORMULA. There is no impact score here and there must not
 * be one: multiplying normalized factors by weights we invented is fake rigor, and it collapses to
 * every page scoring about the same. The model holds the page, the product and the money, and it
 * ranks with reasons.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { readSpeed, FULL_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl, isDeadPage } from "./landingPage";
import { persistPageShots, deletePageShots } from "./pageShots";
import { buildPageModelText, buildPageUserContent, PAGE_SITUATIONS, clampSentence } from "./pageAnalysisBrief";
import { CITED_SOURCE_KEYS, citedSource } from "@/constants/citedSources";

/**
 * ⚠️ NO `.max()` ON ANY STRING, AND NO `.optional()` ON ANY FIELD. Both have cost real findings.
 *
 * Zod does not TRIM an over-long string, it REJECTS the whole object — three correct, specific
 * findings were once thrown away because the sentences ran to 266 characters instead of 200, and
 * the owner was told Blot could not finish reading their page. Length is a presentation preference:
 * it belongs in the description (where overshooting is free) and in the clamp below.
 *
 * `.optional()` is worse. The structured-output modes these tiers route through require `required`
 * to list every property, so one optional field 400s the entire call. Ask for every field, every
 * time, and use `.nullable()` if a value can genuinely be absent.
 *
 * ⚠️ KEY ORDER IS LOAD-BEARING. The model fills these in order, so `findings` and `working` come
 * BEFORE `summary` and `verdict`. Declaring a conclusion above its reasoning makes the model commit
 * to a verdict first and then assemble evidence for it, which is the wrong way round.
 */
const AuditSchema = z.object({
  /**
   * ⚠️ FIRST, BECAUSE THE FRAME DECIDES EVERY FINDING UNDER IT. The model was choosing this
   * silently and the owner only found out it had chosen wrong by reading advice that felt off —
   * live on blot.dev it judged a free-trial signup page as a checkout and told the owner to put
   * $59/month on the first screen. Declared before the findings, it commits to a shape and reasons
   * from it; declared after, it would be a label written to fit whatever it had already said.
   *
   * ⚠️ FREE TEXT, NOT AN ENUM. A list we picked would be the same mistake one level up: the shapes
   * we thought of, imposed on businesses we did not. It is shown to the owner verbatim, so a wrong
   * frame is visible in one glance instead of hiding inside five findings.
   */
  page_type: z
    .string()
    .describe("What this page is actually FOR, in your own words and under 40 characters: a checkout, a free trial signup, a demo request, a call to book, a quote form, an app install, a newsletter signup, something else. Decide it from the business and the page itself, never from the campaign objective — the objective is what Meta optimizes, not what this page does."),
  /**
   * ⚠️ DISCOVERY, NOT AN ASK. Nothing in the product has ever asked what promotion the owner
   * already runs, so Blot DERIVES one inside the angles message and prices break-even against a
   * discount nobody confirmed. The page is the honest place to find out: a promo bar, a popup, a
   * strikethrough price are all right there in a read we are already paying for. Asking the owner
   * cold is the interrogation the beats exist to avoid; reporting what their own page says is not.
   *
   * ⚠️ QUOTED, NEVER INFERRED. An offer invented from the industry ("stores like this usually run
   * 10% off") would flow straight into break-even as though it were real. Null is the common
   * answer and a good one.
   *
   * ⚠️ NULLABLE, NOT OPTIONAL — one optional property 400s the whole structured call. See the
   * note on the schema above.
   */
  promotion: z
    .string()
    .nullable()
    .describe("Any promotion, discount, bundle, or incentive the page ITSELF advertises, quoted in its own words and under 80 characters: '20% off your first order', 'Free shipping over $50', 'Buy 2 get 1 free', a banner, a popup, a struck-through price. Null when the page sells at full price with no incentive, which is the common case and a perfectly good answer. Only what you actually SAW on the page — never one you would expect this kind of business to run."),
  findings: z.array(
    z.object({
      // Order within a finding is reasoning order too: see it, decide what to do, THEN distil the
      // headline. Asking for the headline first produces a slogan the detail is written to justify.
      issue: z
        .string()
        .describe("What it costs them and why, in ONE sentence under 140 characters, citing what you actually saw. Renders verbatim: plain punctuation, no em dashes, no semicolons."),
      fix: z
        .string()
        // ⚠️ THE EXAMPLE TEACHES THE REGISTER, so it cannot use the words the instructions ban.
        // These two read "above the fold" and "hero CTA" and got exactly that back.
        .describe("How to make the change, in one or two sentences. The specific change, not the direction: not 'strengthen the offer' but 'put the $34.95 price and the Add to Cart button where people see them before they scroll'. Same punctuation rules, and the same plain words."),
      action: z
        .string()
        .describe("The change as a short instruction the owner scans in a list, UNDER 60 CHARACTERS, starting with a verb, no full stop. 'Show the $59 a month price on the first screen'. This is the headline; `fix` is the detail underneath it."),
      severity: z
        .string()
        .describe("'critical', 'important', or 'minor'. Read the rubric in the instructions before choosing: critical is a short, closed list, not a strength of feeling."),
      effort: z
        .string()
        .describe("How big a job it is. 'quick' = a copy, price, or setting change, under an hour. 'moderate' = new content, images, or design work. 'project' = a bigger piece of work, or a change to how the site itself is built."),
      viewport: z
        .string()
        .describe("'mobile' if you saw this on the phone render, 'desktop' if on the desktop render, 'both' when it is true of both."),
      section: z
        .number()
        .describe("Which numbered section of that viewport this is about (1 is what a visitor sees before scrolling). Use 0 when it is about the whole page rather than one place."),
      // ⚠️ A KEY, NOT A URL, AND `.nullable()` RATHER THAN `.optional()` — see the note above.
      // Asked for LAST on purpose: a citation slot offered before the finding is written invites the
      // model to go looking for a statistic to fill it, which is the failure this exists to stop.
      source_key: z
        .string()
        .nullable()
        .describe(`Null on almost every finding. Only when you quoted a published benchmark, name the reference it came from, one of: ${CITED_SOURCE_KEYS.join(", ")}. Never a URL and never a name outside that list.`),
    }),
  ).describe("Ranked worst-money-first. An empty array is a real and respectable answer for a good page."),
  working: z
    .array(z.string())
    .describe("What this page already does well. ONE short sentence each, under 120 characters, naming the specific thing. Only what you actually saw. An empty array is fine."),
  summary: z
    .string()
    .describe("Your read in AT MOST THREE SENTENCES. Do NOT restate the findings: the owner reads them directly below this. Use it to say what you make of the page as a whole and what you would do first — and 'first' must mean the findings at the TOP of your list, not different ones. Plain punctuation, no em dashes, no semicolons."),
  verdict: z
    .string()
    .describe("Exactly one of: 'ready' (send paid traffic here), 'fix_first' (it will work once the criticals are fixed), 'not_ready' (do not send paid traffic here yet)."),
});

/** Backstop against a runaway paragraph breaking the card layout. The style rule lives in the schema. */
const ISSUE_CHARS = 320;
/**
 * ⚠️ `fix` NEEDS ITS OWN, LARGER CEILING AND WAS SHARING `issue`'s. The schema asks `issue` for ONE
 * sentence under 140 characters and `fix` for one or two sentences carrying a concrete change — so
 * capping both at 320 caps the longer field at roughly its natural length, and it overran. Live on
 * blot.dev a genuinely good fix came back at 321 characters and reached the owner as "...pull the
 * same logic up to the free trial call to action where the decision actually happen…", cut mid-word.
 *
 * Still a backstop, not a style rule: the schema asks for two sentences and overshooting there is
 * free, while a limit inside the schema would make Zod reject the whole read.
 */
const FIX_CHARS = 560;
const SUMMARY_CHARS = 4000;

const VERDICTS = new Set(["ready", "fix_first", "not_ready"]);
const SEVERITIES = new Set(["critical", "important", "minor"]);
const VIEWPORTS = new Set(["mobile", "desktop", "both"]);
const EFFORTS = new Set(["quick", "moderate", "project"]);
/**
 * The scannable headline. Long enough for a real instruction, short enough to read in a list.
 *
 * ⚠️ A BACKSTOP, NOT THE STYLE RULE — and at 72 it was acting as the style rule. The schema asks for
 * under 60 characters, which is where the brevity should come from; this only exists so a runaway
 * sentence cannot break the layout. Set barely above the target, it clipped honest 75-character
 * headlines instead, and on nomohaus.com dropped the words "on desktop" from a desktop-only finding.
 */
const ACTION_CHARS = 96;
/** A short noun phrase, not a sentence. 'A free trial signup for a SaaS product' fits. */
const PAGE_TYPE_CHARS = 48;
/** A quoted promo line, not a paragraph. 'Free shipping on orders over $50' fits twice over. */
const PROMOTION_CHARS = 120;

/**
 * Coerce one finding into the shape the UI and the DB agree on.
 *
 * ⚠️ THE VIEWPORT IS WHAT MAKES THE SECTION MEAN ANYTHING. Section numbers restart per device, so
 * "section 3" with no device names a place nobody can find — and the viewer would scroll to the
 * wrong part of the page with total confidence. An unrecognized viewport degrades to a whole-page
 * finding rather than pointing somewhere arbitrary.
 */
function normalizeFinding(f) {
  const severity = String(f?.severity || "").trim().toLowerCase();
  const viewport = String(f?.viewport || "").trim().toLowerCase();
  const known = VIEWPORTS.has(viewport);
  const section = Number.isFinite(f?.section) ? Math.max(0, Math.round(f.section)) : 0;
  const effort = String(f?.effort || "").trim().toLowerCase();
  return {
    // The headline. Falls back to the issue so a finding is never renderless — a card with no title
    // is worse than a long one.
    action: clampSentence(f?.action || f?.issue, ACTION_CHARS),
    issue: clampSentence(f?.issue, ISSUE_CHARS),
    fix: clampSentence(f?.fix, FIX_CHARS),
    severity: SEVERITIES.has(severity) ? severity : "important",
    // An unrecognised effort degrades to the middle rather than promising a quick win we can't back.
    effort: EFFORTS.has(effort) ? effort : "moderate",
    viewport: known ? viewport : null,
    // A section without a device is not a location. Drop it rather than scroll somewhere wrong.
    section: known && section > 0 ? section : 0,
    // ⚠️ CHECKED AGAINST THE MAP, NOT TRUSTED. An invented key would render a tag pointing nowhere,
    // which is the exact "looks verified until you click it" failure the allowlist exists to stop.
    // Dropping it leaves the claim standing as plain text, which is the honest downgrade.
    source_key: citedSource(String(f?.source_key || "").trim()) ? f.source_key.trim() : null,
  };
}

/** Sort order for the report. The model already ranked; this only guarantees criticals lead. */
const SEVERITY_RANK = { critical: 0, important: 1, minor: 2 };

/**
 * Read one page and come back with a professional opinion.
 *
 * @param {Object}  params
 * @param {string}  params.url          what the owner typed
 * @param {Object}  [params.product]    { selling, what_it_is, price } from the RECORD, never the page
 * @param {string}  [params.objective]  the campaign objective, when they named one
 * @param {Object}  [params.meter]      billing meter for the LLM call
 * @param {boolean} [params.forceFresh] re-measure speed rather than serving the stored reading
 * @param {number}  [params.speedWait] how long to hold for a cold speed measurement. Defaults to the
 *   full wait, which is right when the owner clicked Analyze and is watching. A caller doing this
 *   INSIDE something else (the campaign build) passes a shorter one — see the note below.
 * @param {AbortSignal} [params.abortSignal] cancels the vision call when the caller goes away
 * @param {Object} [params.business] { name, what_they_do, industry, who_they_sell_to } from the brand kit
 * @param {Object} [params.storage] { supabase, userId } — where to keep the page's pictures. Omit
 *   and the read still runs, it just leaves nothing behind to look at afterwards.
 * @param {string} [params.situation] which of PAGE_SITUATIONS this read is. Defaults to the owner
 *   asking, because that is what this file was built for. The ANALYZER passes DIAGNOSING: money is
 *   already spent and the funnel is leaking at or past this page, which changes the job from
 *   "review this page" to "explain THIS leak from what you can see".
 * @param {string} [params.leakNote] the stage that is losing people, when one is known. Only
 *   meaningful alongside DIAGNOSING.
 * @param {Object} [params.adCreative] { image, label } — the ad whose clicks land here. See below:
 *   this is what makes the match check about the AD rather than the product record.
 * @returns {Promise<Object>} { status, url, verdict, summary, working, findings, speed, screenshot_url, shot_paths, content_hash, error }
 */
export async function auditLandingPage({
  url,
  product = null,
  objective = null,
  business = null,
  meter,
  forceFresh = false,
  speedWait = FULL_WAIT_MS,
  abortSignal,
  storage = null,
  situation = PAGE_SITUATIONS.OWNER_ASKED,
  leakNote = null,
  adCreative = null,
}) {
  const target = normalizeWebUrl(url);
  if (!isWebUrl(target) || isBlockedUrl(target)) {
    return fail(target, "unreachable", "That isn't a web address I can open. Paste the link to the page you want me to look at.");
  }

  // In parallel: the scrape is the slow half and the speed read is usually a stored row. Neither
  // waits on the other, and losing the speed reading must never cost the page read.
  const [scraped, speed] = await Promise.all([
    scrapeLandingPage(target).catch((err) => {
      console.warn("[auditLandingPage] scrape failed:", String(target).slice(0, 80), err.message);
      return null;
    }),
    /**
     * ⚠️ THE ONE SURFACE WHERE A LONG WAIT IS THE RIGHT ANSWER, and 20 seconds was not long enough.
     * The owner clicked Analyze and is watching a progress list, so a cold measurement is worth
     * waiting for — everywhere else the wait buys a number nobody asked for. At ROUTINE_WAIT_MS the
     * first report on any new page came back with no speed section at all (live on nomohaus.com),
     * and the audit stored that null forever.
     *
     * FULL_WAIT_MS is the point the PSI requests themselves abort, so nothing is left running past
     * it. It costs no wall clock in the normal case: this races the scrape in the same Promise.all,
     * and both finish long before the vision call that follows.
     *
     * Never throws either way — readSpeed resolves null on a timeout and the catch covers the rest,
     * so a measurement that genuinely fails drops the speed section instead of the whole report.
     *
     * ⚠️ AND IT IS THE DEFAULT, NOT THE RULE — `speedWait` exists for the caller that is not this
     * surface. The campaign build runs this read INSIDE something else: the owner is waiting on a
     * campaign, not on a page, and every second the full wait costs there is a second spent on a
     * number they did not ask for. That caller passes ROUTINE_WAIT_MS and takes a report with no
     * speed section over a slower build. Anyone who came here to look keeps the long wait.
     */
    readSpeed(target, { wait: speedWait, forceFresh }).catch(() => null),
  ]);

  if (!scraped) {
    return fail(target, "unreachable", "I couldn't open that page. Check the link is right, or try again in a moment.");
  }
  // ⚠️ NEVER REVIEW A 404. A dead address returns a perfectly readable page — a Shopify "Page not
  // found" screen has the store header, a search box and product links — so the read comes back
  // confident, specific, and entirely about the store's error template.
  if (isDeadPage(scraped)) {
    return fail(
      target,
      "dead",
      `That address returns ${scraped.http_status} — the page isn't there. If an ad points at it, every click is landing on a dead end, and that is the finding.`,
      { screenshot_url: scraped.screenshot_url || null, content_hash: scraped.content_hash || null },
    );
  }

  // What the ads sell and promise. Only the fields that came from the RECORD — the whole value of
  // the match check is catching "your record says $34.95, the page says $37.00", which a price read
  // off the page cannot do because it would simply agree with itself.
  const campaign = { ...(product || {}), ...(objective ? { objective } : {}) };

  const text = buildPageModelText({
    /**
     * ⚠️ THE INTRO IS NOT DECORATION — IT IS THE ONLY LINE THAT SAYS WHY THIS READ IS HAPPENING,
     * and "the owner asked you to review this" is a lie on three of the four surfaces now. The
     * analyzer arrives here because money is leaking, and a read that thinks it was invited to give
     * a general opinion writes a general opinion. The situation carries the framing; this carries
     * the occasion.
     */
    intro: situation === PAGE_SITUATIONS.DIAGNOSING
      ? `Landing page for a campaign that is already spending and losing people (${target}).`
      : `Landing page the owner asked you to review (${target}).`,
    situation,
    leakNote,
    campaign: Object.keys(campaign).length ? campaign : null,
    /**
     * ⚠️ WITHOUT THIS THE READ APPLIES ECOMMERCE HABITS TO EVERY BUSINESS. Live on blot.dev — a
     * SaaS free trial — it recommended putting $59/month on the first screen, which is the correct
     * instinct for a product page and often the wrong one for a trial funnel, where a price above
     * a "try it free" button reliably lowers signups. It had the price and the objective and still
     * got it wrong, because a business MODEL is not something you can infer from a number.
     *
     * The brand kit was already loaded three feet away for chat. The one surface whose whole job is
     * judging a page was the only one that never saw it.
     */
    business,
    platform: scraped.platform || null,
    // Who else loads code here. Free — read from the markup already fetched for the platform
    // fingerprint — and present even on the runs where Google's measurement times out.
    thirdParty: scraped.third_party || [],
    viewports: scraped.viewports || {},
    markdown: scraped.markdown,
    markdown_truncated: scraped.markdown_truncated,
    dismissed: scraped.dismissed || [],
    speed,
  });

  /**
   * ⚠️ STARTED CONCURRENTLY WITH THE MODEL CALL, WHICH IS THE ONLY REASON IT IS FREE. Rendering and
   * uploading two full-page images is a few seconds of download and sharp. Run after the read, that
   * is a few seconds the owner watches a spinner for; run before it, the same. The vision call takes
   * far longer than both, so started here it finishes inside a wait that already exists.
   *
   * ⚠️ NOT IN THE Promise.all WITH IT. `Promise.all` fails fast, so a rejected upload would throw
   * away a completed, already-paid-for vision call over a picture — and the reverse leaks: a
   * cancelled read (the panel's Cancel button aborts mid-call) would leave two uploaded images with
   * no row that will ever point at them. Awaited separately on both paths, and swept on the failing
   * one, so neither outcome can strand the other.
   */
  const shotsPromise = storage
    ? persistPageShots(scraped.viewports || {}, storage).catch((err) => {
      console.warn("[auditLandingPage] shot persistence failed:", err.message);
      return null;
    })
    : Promise.resolve(null);

  let object;
  try {
    ({ object } = await generateObjectWithFallback("premium", {
      schema: AuditSchema,
      system: SYSTEM,
      // buildPageUserContent, NOT buildPageModelContent — this is a user message, so image parts are
      // `{type:"image"}`. The `media` dialect is for tool results and is rejected here.
      //
      /**
       * ⚠️ THE AD GOES IN FIRST, AND IT IS WHAT MAKES THE MATCH CHECK ABOUT THE AD. Without it this
       * read compares the page against the product RECORD — which catches a price contradiction and
       * misses everything about the promise the visitor actually clicked. Only the analyzer has a
       * live creative to send, and it is the surface where the mismatch costs real money: the ad
       * shot on warm oak, the page's hero a white cutout on grey, and a click-to-cart rate nobody
       * could explain from the numbers alone.
       *
       * `ad_promise` on the campaign object carries the COPY (it is what flips `hasAdCopy` in the
       * brief); this carries the picture. Both or neither — copy without the image lets the read
       * claim a visual continuity check it never made.
       */
      messages: [{
        role: "user",
        content: buildPageUserContent(
          text,
          scraped.viewports || {},
          adCreative?.image ? [{ label: adCreative.label || "THE AD whose clicks land on this page:", image: adCreative.image }] : [],
        ),
      }],
      maxOutputTokens: 3000,
      meter,
      // The one expensive call. Aborting it is what makes the panel's Cancel button real rather
      // than cosmetic — see the route, which passes the browser's disconnect straight through.
      abortSignal,
    }));
  } catch (err) {
    // No row is coming, so nothing will ever reference these. Sweep them rather than leaving blobs
    // in the bucket that no prune can ever find — the 30-day prune walks ROWS.
    //
    // ⚠️ AWAITED, NOT DETACHED, EVEN THOUGH IT DELAYS AN ERROR. The route answers immediately after
    // this throws and the serverless instance can be frozen the moment it does, so a fire-and-forget
    // cleanup is a coin flip that leaves exactly the orphan it was written to prevent. Same reason
    // recordScrapeUsage is awaited in landingPage.js. deletePageShots cannot throw.
    if (storage) {
      const paths = await shotsPromise;
      if (paths) await deletePageShots([paths], storage);
    }
    throw err;
  }
  const shot_paths = await shotsPromise;

  const findings = (object?.findings || [])
    .map(normalizeFinding)
    .filter((f) => f.issue)
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);
  const verdict = VERDICTS.has(object?.verdict) ? object.verdict : deriveVerdict(findings);
  const pageType = clampSentence(object?.page_type, PAGE_TYPE_CHARS);
  const promotion = clampSentence(object?.promotion, PROMOTION_CHARS) || null;

  dogfoodLog(
    `[BLOT DOGFOOD] landing page audit: read ${target} — ${scraped.markdown?.length || 0} chars,`
      + ` ${scraped.viewports?.mobile?.tiles?.length || 0} phone + ${scraped.viewports?.desktop?.tiles?.length || 0} desktop section(s),`
      + ` speed ${speed ? "yes" : "no"} — ${verdict}, ${findings.length} finding(s)`
      + `${product ? ` — checked against ${product.selling || "a product record"}` : " — no product to check the match against"}`,
  );

  return {
    status: "ok",
    url: target,
    verdict,
    // What Blot took this page to BE. Shown to the owner, so a wrong frame is caught in a glance.
    page_type: pageType || null,
    /**
     * ⚠️ NOT PERSISTED, AND THAT IS DELIBERATE. `landing_page_audits` has no column for it and
     * migrations do not reliably reach prod — `storeAudit` names its columns, so inserting one
     * that does not exist fails the whole write and loses a read already paid for. The DECISION
     * belongs on the strategy document anyway (see recordOffer); this is only the discovery that
     * seeds it, and once the offer field is written the audit never needs to be asked again.
     */
    promotion,
    summary: clampSentence(object?.summary, SUMMARY_CHARS),
    working: (object?.working || []).map((w) => clampSentence(w, ISSUE_CHARS)).filter(Boolean),
    findings,
    speed: speed || null,
    screenshot_url: scraped.screenshot_url || null,
    platform: scraped.platform || null,
    // Stored so chat can answer "which of these should I drop" without paying to re-scrape the page.
    third_party: scraped.third_party || [],
    // Null when there was nowhere to put them, when the render failed, or when the upload did. The
    // report renders its findings without pictures in all three cases.
    shot_paths: shot_paths || null,
    /**
     * Where the two captures live on the capture host, WITHOUT the tiles.
     *
     * ⚠️ FOR THE CALLER THAT HAS NOWHERE TO PUT PICTURES YET. The pre-signup read at /start runs
     * with `storage: null` — the page-shots bucket is keyed by user folder and there is no user —
     * so shot_paths is null and the evidence would be lost the moment Firecrawl expires these
     * links. The claim re-renders from here once a folder exists. Two strings.
     *
     * ⚠️ NOT `scraped.viewports`, WHICH IS WHAT THIS WAS NEARLY. That object carries the tiled
     * image data the model was shown, and the lead row it would be stored in is JSONB.
     *
     * storeAudit names its columns explicitly, so this never reaches landing_page_audits.
     */
    shot_sources: {
      mobile: scraped.viewports?.mobile?.screenshot_url || null,
      desktop: scraped.viewports?.desktop?.screenshot_url || null,
    },
    content_hash: scraped.content_hash || null,
    error: null,
  };
}

/**
 * The verdict when the model gave one we don't recognise. Derived from what it found rather than
 * defaulting to a guess: a page with a critical is not one to send paid traffic at, and a page with
 * nothing on it is ready. This is a fallback, not the primary path — the model names its own.
 */
function deriveVerdict(findings) {
  if (findings.some((f) => f.severity === "critical")) return "not_ready";
  return findings.length ? "fix_first" : "ready";
}

function fail(url, status, message, extra = {}) {
  return {
    status,
    url,
    verdict: null,
    page_type: null,
    promotion: null,
    summary: null,
    working: [],
    findings: [],
    speed: null,
    screenshot_url: null,
    platform: null,
    shot_paths: null,
    content_hash: null,
    error: message,
    ...extra,
  };
}

/**
 * Everything specific to THIS surface. The professional standard itself is in the user message via
 * buildPageModelText — this only says what to produce and the two things that would make the output
 * useless: a padded list, and a verdict that disagrees with its own findings.
 */
/**
 * What 'critical' means, as a closed list rather than a strength of feeling.
 *
 * ⚠️ THE AUDIT SHIPPED WITHOUT THIS AND IMMEDIATELY CRIED WOLF. On blot.dev the record said $59 and
 * the page's entry plan was $59 — agreement — but the read called "there is also a $119 plan" a
 * CRITICAL price mismatch, and led the whole report with it. Severity decides what the owner reads
 * first and whether they trust the second finding, so it cannot be a mood. Adapted from the
 * pre-launch check's rubric, which has held up.
 *
 * ⚠️ DECLARED ABOVE SYSTEM ON PURPOSE — SYSTEM spreads it at module load, so defining it below
 * would throw on import (temporal dead zone), not at call time.
 */
const CRITICAL_RUBRIC = [
  "SEVERITY IS A RULE, NOT A FEELING. 'critical' means paid traffic sent here today is wasted no matter how good the targeting and the creative are. EXACTLY FIVE THINGS QUALIFY:",
  "  1. The page does not load, errors, or is a holding page.",
  "  2. It sells something other than what is being advertised.",
  "  3. There is no way to do the thing this campaign optimizes for.",
  "  4. The page CONTRADICTS the price on the record. A page offering several plans, or a range, is not a contradiction when the advertised price is one of them: say so as an 'important' clarity note if it is worth saying at all.",
  "  5. Something blocks the way in before the offer: a login wall, a region block, a mandatory quiz.",
  "Everything else is 'important' or 'minor', however strongly you feel about it. A missing nice-to-have is never critical.",
];

const SYSTEM = [
  "You are reading one landing page for its owner and writing up what you find.",
  "",
  // ⚠️ WHO IS READING. Without this the read pitches at a beginner and spends its best slot telling
  // someone who buys traffic every day that they should have a clear call to action.
  "THE READER RUNS THEIR OWN META ADS AND IS GOOD AT IT. They do not need to be told to have a clear CTA, to add trust signals in general, or that mobile matters. Assume everything an experienced advertiser already knows, and spend your findings on what THEY cannot see: the page against their own record, the specific thing on THIS page that a cold visitor stalls on, and the numbers you were handed. If a finding could have been written without opening this page, delete it.",
  "",
  "Rank by MONEY. The finding that costs the most goes first, whatever kind of problem it is. Do not group by kind and do not pad: a good page with two findings is a better report than the same page with eight, because the two get read.",
  "Finding nothing is a real answer. Say so.",
  "",
  // ⚠️ EXPERT AT ADS IS NOT EXPERT AT ENGINEERING, AND THE READ KEPT CONFUSING THE TWO. Live on
  // blot.dev it wrote "4.4s LCP on mobile" — a correct number wrapped in an acronym the owner has
  // no reason to know, which makes a finding they cannot act on look like one they cannot argue
  // with. Keep every number and drop every acronym: "the page takes 4.4 seconds to draw on a phone"
  // is the same fact and the owner can take it to someone.
  "WRITE IT THE WAY YOU WOULD SAY IT OUT LOUD. Short sentences. Ordinary words. Keep every number and drop every acronym: not 'LCP' but 'how long the page takes to draw', not 'above the fold' but 'before they scroll', not 'CTA' but 'the button'. If a term needs explaining, you picked the wrong term — explaining it in a parenthesis is not a fix. The reader buys traffic for a living and has never read a Lighthouse report.",
  "",
  ...CRITICAL_RUBRIC,
  "",
  "`working` is not a courtesy paragraph. Name what this page genuinely does well, so the owner knows what NOT to change when they act on the rest.",
  "",
  "The verdict must follow the findings you just wrote: 'not_ready' if any of them is critical, 'ready' only if you would spend your own money sending cold traffic here today.",
].join("\n");
