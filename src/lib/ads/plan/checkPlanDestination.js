/**
 * checkPlanDestination — OPEN the page the ads will point at, BEFORE the owner approves.
 *
 * Blot would otherwise push a campaign at a destination it has never looked at: the URL rides
 * through the plan as a string and nothing ever fetches it. That is the one check an agency
 * always does, and it is the cheapest money Blot can save — a dead link or a page selling
 * something else wastes the entire budget no targeting or creative can rescue.
 *
 * Two findings, deliberately separate:
 *   1. Can it be opened at all (deterministic, from the scrape result).
 *   2. Does it deliver what this campaign is selling (one cheap LLM read of the page's text).
 *
 * The second is the differentiated half: Blot holds BOTH the campaign and the page, so it can
 * catch "this plan sells a skincare serum, the destination is a SaaS waitlist" — the exact
 * mismatch that showed up in dogfooding. Generic CRO advice is not the goal and the prompt says so.
 *
 * NO CACHE. Every build reads the page. There used to be a 7-day reuse of a clean read from an
 * earlier build, guarded by a content hash — worth having when a fresh read cost two paid
 * screenshot scrapes and a vision call. After text-first it saved exactly one cheap model call,
 * because the fetch that produced the hash ran either way, and it bought that with two DB queries,
 * three guards, and a staleness hole (a restyled page whose words are unchanged). Deleted.
 *
 * TEXT FIRST, EYES ON DOUBT. Every build gets one text-only fetch and a cheap read, because all
 * five fatal defects (CRITICAL_RUBRIC) are answerable from words plus the plan. The expensive
 * half — two screenshot fetches and ~14k tokens of images through a vision model — fires only
 * when the cheap read cannot answer: the page came back nearly textless, or it wants to claim
 * something is MISSING, which text is not allowed to establish on its own.
 *
 * This used to run the other way round, vision by default with text as the fallback. That paid
 * the expensive read on every build to produce, most of the time, layout advice arriving at the
 * exact moment the owner is least able to act on it: thumb over the Launch button, told in the
 * same breath that none of it blocks the launch. Advice like that doesn't just fail to land, it
 * teaches the owner to skim the channel it arrives on, and the one finding that WAS fatal gets
 * skimmed with it. So the pre-launch moment now carries the fatal findings, and the rest waits
 * for a surface where the owner came to look (the Review step) or for a measured leak, where the
 * same sentence is evidence instead of an opinion.
 *
 * WHERE IT SURFACES: Blot's own reply (buildDestinationCheckNote) at build time, and the Review
 * step's advisories when the owner goes there. There is no longer a findings card under the
 * plan, which means the note below is the only thing speaking at the moment of the build. Read
 * its doc comment before changing what it withholds.
 *
 * Fails open everywhere and never blocks: findings surface as decision_notes on the brief the
 * owner approves (same {key,severity,title,detail} shape as deriveClampNotes), so the owner
 * decides.
 *
 * The OUTCOME is stamped on the plan either way (`destination_check`), including a clean read,
 * because "your page is fine" and "nobody opened your page" have to look different to the owner.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl, isDeadPage } from "@/services/analysis/onDemand/landingPage";
import { buildPageAnalysisBrief, buildCampaignContextBlock, presentViewports, PAGE_SITUATIONS, clampSentence } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { PAGE_SECTION_CAP } from "@/services/analysis/onDemand/imageBytes";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanProduct, getPlanProductName } from "./planAccessors";

const MAX_FINDINGS = 3;
// NOTE: there is deliberately no text cap here. scrapeLandingPage already caps the markdown
// (MAX_MARKDOWN_CHARS), and a second, smaller cap downstream is exactly how this check came to
// judge nomohaus.com on the first 6000 of the 8000 characters it had paid for — the page's
// shipping and returns section starts at 6057, and the read called both absent.
// Below this much text, the page builds itself in the browser and a text-only read is working
// from nothing. Deliberately low: too high and every ordinary Shopify page escalates, which is
// the current system with extra steps. Watch the dogfood log for what actually trips it.
const THIN_MARKDOWN_CHARS = 600;
// clampSentence + FINDING_CHARS moved to pageAnalysisBrief, where every surface that turns a page
// read into findings can reach them. Re-exported here because this file is where they used to live.
export { clampSentence };

/**
 * Does this plan send clicks to a page the owner controls? Native lead forms don't, so there is
 * nothing to open.
 *
 * The question is about the DESTINATION, not the objective. Objective alone gets SALES and
 * TRAFFIC right and LEADS wrong: a leads campaign optimizing an on-site form sends every click
 * to a page exactly like a sales campaign does, and gating on the objective meant that page was
 * the one destination Blot never looked at before spending on it. LEADS splits on the ad set's
 * conversion location (getPlanLeadDestination), which is where Meta actually keeps it.
 *
 * Read the objective the STRATEGIST settled on (resolvePlanObjective), never the one the model
 * passed in — those legitimately differ (honor-but-advise, upper-funnel inference), and reading
 * the wrong one decides this question about a campaign that isn't being built.
 *
 * @param {string} objective         the resolved campaign objective
 * @param {Object} [planData]        final plan_data, for the LEADS destination read. Omitted (or
 *   absent ad sets) falls through to INSTANT_FORM, which is the safe answer: no page opened.
 */
export function planUsesWebsiteDestination(objective, planData = null) {
  const o = String(objective || "").toUpperCase().replace(/^OUTCOME_/, "");
  if (o === "SALES" || o === "TRAFFIC") return true;
  if (o === "LEADS") return getPlanLeadDestination(planData) === "WEBSITE";
  return false;
}

// NOTHING here is a hard length or count limit, and that is deliberate.
//
// This schema used to carry `.max(200)` on issue/fix and `.max(3)` on the array. Zod does not
// trim an over-long string, it REJECTS the object — so a read that had gone perfectly was thrown
// away whole for being wordy. Measured on nomohaus.com: three correct, specific findings (a hero
// button pointing at a collection instead of the product, no shipping or returns copy anywhere,
// an empty grey block at the foot of the page) were discarded because the sentences ran to 266
// characters instead of 200, and the owner was told "Blot couldn't finish reading it".
//
// Length is a PRESENTATION preference. It belongs in the description, where it shapes what the
// model writes, and in the mapping below, which clamps what actually reaches the card. It must
// never be able to cost the whole analysis.
const FindingsSchema = z.object({
  findings: z
    .array(
      z.object({
        issue: z.string().describe("What is wrong, in plain language, citing what you actually saw on the page. Aim for one sentence, under 200 characters. This renders verbatim in the product, so write it with plain punctuation: no em dashes and no semicolons."),
        fix: z.string().describe("The specific change the owner should make before launching. Aim for one sentence, under 200 characters. This renders verbatim in the product, so write it with plain punctuation: no em dashes and no semicolons."),
        severity: z.string().describe("'critical' only for one of the five listed defects, else 'warn'."),
        // The safety valve on the cheap read. The model is told to report a suspected absence
        // rather than suppress it, and to FLAG it, so Blot can go and look before repeating it.
        //
        // REQUIRED, and it has to stay that way. The `fast` tier this read runs on routes to a
        // provider in strict structured-output mode, which requires `required` to list EVERY
        // property — so a `.optional()` field 400s the whole call, not just that field. Shipping
        // it optional made every build's text read return `unjudged`, and no unit test could see
        // it because the router is mocked. Ask for the boolean every time instead.
        claims_missing: z
          .boolean()
          .describe("True when this finding says something is NOT on the page, false otherwise. You are reading extracted main content, so something can be absent from your copy and present on the page."),
      }),
    ),
});

// The five defects that make a campaign unwinnable before it starts. Severity is a RULE here, not
// a judgment call, because it decides what interrupts the owner at the moment they launch — and
// every one of these is answerable from the page's words, which is what lets the cheap text read
// carry the check on its own. Anything needing eyes on the layout is a matter of degree, and
// matters of degree are 'warn'.
const CRITICAL_RUBRIC = [
  "- 'critical' means this campaign cannot work against this page at all. EXACTLY FIVE things qualify:",
  "  1. The page doesn't load, errors, or is a holding page.",
  "  2. It sells something other than what this campaign sells.",
  "  3. There is no way to do the thing this campaign optimizes for.",
  // ⚠️ THE SAME TRAP THE AUDIT ALREADY DISARMED, AND HERE IT STOPS A LAUNCH. `catalog_price` is one
  // row out of the catalog, so a page selling bundles or tiers shows a different number first as a
  // matter of course. The audit's rubric carves that out; this one did not, which left the harsher
  // of the two surfaces — the one that can block a campaign — with the looser rule.
  "  4. The price on the page contradicts the price you were given. The campaign's break-even was built on that number. A page offering bundles, tiers or a range is NOT a contradiction when the number you were given is one of them: that is 'warn' at most, and usually nothing.",
  "  5. Something blocks the way in before the offer: a login wall, a region block, a mandatory quiz.",
  "- Everything else is 'warn', however strongly you feel about it.",
];
// The shared professional standard, plus the bit that is specific to this surface: it returns
// STRUCTURED findings for the Review page rather than prose, and it grades severity.
//
// `partialView` is not optional politeness. A page taller than the tiler's ceiling arrives with
// its foot missing, and a model that hasn't been told stops at the last section it was given and
// reports the returns policy as absent. That is a fabricated finding on a page that is fine, and
// it costs more trust than the finding it displaced.
function buildSystemPrompt(campaign, viewports, partialView) {
  return [
    buildPageAnalysisBrief({ situation: PAGE_SITUATIONS.PRE_LAUNCH, campaign, hasVision: viewports.length > 0, viewports, partialView }),
    "",
    "OUTPUT:",
    `- At most ${MAX_FINDINGS} findings, most costly first. An empty array is the common answer.`,
    ...CRITICAL_RUBRIC,
    // Say it, flag it, don't swallow it. A model told to withhold uncertain findings withholds
    // the real ones too; a model told to flag them keeps the finding and buys Blot a look.
    "- Set `claims_missing` to true whenever your finding says something ISN'T on the page. Report it either way. Blot goes and looks at the page before repeating a missing-thing finding to the owner, so flagging it costs you nothing and swallowing it loses a real defect.",
  ].filter(Boolean).join("\n");
}

// Models return "Critical" and "High" as readily as "critical", and an exact === quietly
// downgraded every one of them.
export function isCritical(f) {
  return /^critical$/i.test(String(f?.severity || "").trim());
}

// Words that make a claim about something NOT being there. The model's own `claims_missing` flag
// is the real answer; this is the backstop for when it omits the field, and it errs toward
// escalating because the cost of being wrong is one extra look at the page.
const ABSENCE_LANGUAGE = /\b(no|not|none|never|missing|absent|nowhere|lacks?|lacking|without)\b/i;

export function claimsSomethingMissing(f) {
  if (typeof f?.claims_missing === "boolean") return f.claims_missing;
  return ABSENCE_LANGUAGE.test(String(f?.issue || ""));
}

// A fatal finding that Blot has not earned the right to state. Only criticals are held to this:
// a warn that guesses wrong costs the owner a moment, a critical that guesses wrong tells them
// their working store has no checkout.
const isUnconfirmedAbsence = (f) => isCritical(f) && claimsSomethingMissing(f);

/**
 * Turn the stamped check into an instruction for the chat reply, or null when there's nothing
 * to say. Same shape as build_campaign's lead_form_note: the tool result carries a plain
 * directive and the model relays it.
 *
 * Needed because the plan's own data isn't enough to make Blot speak. A clean page writes zero
 * decision_notes, so the model saw nothing worth mentioning and said nothing — the owner was
 * left assuming their page had never been opened. The one outcome that most needs saying out
 * loud is the one that leaves no other trace.
 *
 * THIS IS NOW THE ONLY VOICE. The findings card under the plan is gone, so anything not said
 * here is said nowhere the owner is looking at build time. That changes what these notes have to
 * do: they used to be able to lean on the card ("the owner can already see this"), and leaning
 * on a surface that no longer exists is how a check runs perfectly and tells nobody. The Review
 * step still carries the full list, but that is a page the owner has to go to.
 *
 * @param {Object} planData  final plan_data, carrying destination_check
 * @returns {string|null}
 */
export function buildDestinationCheckNote(planData) {
  const check = planData?.destination_check;
  if (!check?.url) return null;

  // FACTS ONLY. Nothing below says how long the reply should be, which findings to lead with, or
  // what to hold back. Earlier versions did all three — "tell them in one line", "don't list the
  // smaller ones, say you have them" — and two things went wrong. The reply came out recited,
  // because an instruction that specific is easier to follow than to absorb. And the rule about
  // withholding overrode Blot's own read of whether THIS owner, in THIS conversation, wanted the
  // smaller notes. Blot is holding the conversation; it is better placed to judge that than a
  // function that has never seen it.
  //
  // What Blot genuinely cannot work out is the state of the product around it: there is no
  // findings card in chat any more, so this reply is the only place the owner hears any of this,
  // and the Review step carries the full list whenever they go there. That is a fact about the
  // world rather than a sentence to write, so it belongs here.
  const SURFACE = "Nothing in the chat shows the owner any of this on its own — your reply is the only place they hear it. The Review step before launch lists all of it whenever they go there.";

  if (check.status === "clean") {
    return `FACT: you read ${check.url} before building this. It sells what these ads promise and you found nothing wrong with it. ${SURFACE}`;
  }

  if (check.status === "issues") {
    // Severity is stated as what it MEANS, not as a routing rule. Blot decides what that's worth
    // saying; the label alone would have it guessing at Blot's own taxonomy.
    const all = check.findings || [];
    const list = all
      .map((f) => `- ${f.issue} (the fix: ${f.fix}) — ${f.severity === "critical" ? "this one would stop the campaign working at all" : "this one would not stop it working"}`)
      .join("\n");
    // The COUNT is a fact, and giving it costs nothing. Without it Blot twice opened with "one
    // thing worth fixing" and then listed three, because "one thing" is idiomatic for "by the
    // way" and it had no number in hand to notice the clash.
    const count = all.length === 1 ? "1 thing" : `${all.length} things`;
    return `FACT: you read ${check.url} before building this. You found ${count}, and nothing else:\n${list}\nNone of it blocks the launch — pushing is the owner's call either way. ${SURFACE}`;
  }

  const why = {
    unreachable: "nothing loaded, which can mean the page is down or just that it blocks automated visits",
    empty: "it loaded but had no readable text on it",
    not_a_web_page: "it is not a normal web address",
    // Not a maybe, unlike the three above: the server said this address does not exist.
    dead: "the address does not exist, so every click would land on a page-not-found screen and nothing could convert",
  }[check.status];
  // 'unjudged' lands here: Blot got the page but its own read failed. That is Blot's miss, with
  // nothing for the owner to act on, so it stays off the chat and lives on the Review step only.
  if (!why) return null;

  return `FACT: you tried to open ${check.url} before building this and ${why}. So nothing has confirmed this page works, and nobody has looked at it. ${SURFACE}`;
}

function buildCampaignSummary(planData, objective) {
  const product = getPlanProduct(planData) || {};
  return {
    selling: getPlanProductName(planData) || product.name || null,
    what_it_is: product.description || product.summary || null,
    price: product.price_cents != null ? `$${(product.price_cents / 100).toFixed(2)}` : null,
    objective: objective || null,
    campaign_goal: planData?.campaign_goal || planData?.goal || null,
    audience: planData?.audience?.summary || planData?.audience?.description || null,
  };
}

function note(key, severity, title, detail) {
  return { key, severity, title, detail };
}

// Nothing was inspected. No record is stamped on the plan, so the Review step shows no
// landing-page row at all — correct for a lead-form campaign that never had a page.
const SKIPPED = { notes: [], check: null };

/**
 * @param {Object} params
 * @param {Object} params.planData                final assembled plan_data
 * @param {string|null} params.businessUrl        business homepage (push's fallback target)
 * @param {boolean} params.usesWebsiteDestination false for native lead forms — no page to check
 * @param {string|null} [params.objective]        the campaign objective, for the match read
 * @param {function} [params.onStart]             fired once the check commits to a URL, so the
 *   build checklist can light its step at the moment work really begins (never before, or the
 *   owner watches a step that is silently going to be skipped)
 * @returns {Promise<{ notes: Array<{key,severity,title,detail}>, check: Object|null }>}
 *   `notes` are the warnings appended to plan_data.decision_notes (what the reasoning tab and
 *   the chat reply read). `check` is the RECORD of what happened — stamped on the plan so the
 *   Review step can show the outcome even when the page was fine. A clean page produces zero
 *   notes, so without this record "checked, all good" is indistinguishable from "never ran".
 */
export async function checkPlanDestination({ planData, businessUrl, usesWebsiteDestination, objective, onStart }) {
  // Say WHY it didn't run. Silence is the confusing outcome when dogfooding: a clean brief looks
  // identical whether the page passed or the objective never had a page to open.
  if (!usesWebsiteDestination) {
    dogfoodLog(`[BLOT DOGFOOD] plan destination check: SKIPPED (objective ${objective || "?"} sends no clicks to a page)`);
    return SKIPPED;
  }

  // The plan's own URL, else the homepage push will fall back to. When there's neither,
  // deriveClampNotes already warns about the missing URL — don't double up.
  const raw = getPlanLandingUrl(planData) || businessUrl || null;
  if (!raw) {
    dogfoodLog("[BLOT DOGFOOD] plan destination check: SKIPPED (no landing URL and no business URL)");
    return SKIPPED;
  }
  // Committed: there IS a destination and we're about to inspect it. Everything above this line
  // returns without doing any work, which is why the checklist step lights here and not earlier.
  // Never let a progress callback take the build down with it.
  try {
    onStart?.();
  } catch (err) {
    console.warn("[planDestination] onStart callback threw:", err.message);
  }

  const url = normalizeWebUrl(raw);
  const record = (status, notes = []) => ({
    notes,
    check: { url, status, checked_at: new Date().toISOString(), findings: [] },
  });

  if (!isWebUrl(url)) {
    return record("not_a_web_page", [
      note(
        "plan_destination_not_a_web_page",
        "warn",
        "The destination for your ads isn't a web page Blot can open",
        `Your ads point at ${raw}, which isn't a normal web address. Check it's the page you mean before launching, because every click will land there.`,
      ),
    ]);
  }

  // ── The cheap read that always runs ────────────────────────────────────────
  // ONE fetch of the page's TEXT, no screenshots. It answers every fatal question on its own,
  // which is not a coincidence: the five defects that make a campaign unwinnable (CRITICAL_RUBRIC)
  // were chosen because each is answerable from the page's words plus the plan. Anything that
  // needs eyes on the layout is a matter of degree, and matters of degree are 'warn'.
  //
  // This fetch is ALSO the freshness probe for the reuse rule. Those used to be two fetches, a
  // text probe to hash the page and then a full screenshot scrape when the hash had moved, both
  // reading the same page for the same bytes.
  let text = null;
  try {
    text = await scrapeLandingPage(url, { viewports: ["mobile"], screenshots: false });
  } catch (err) {
    console.warn("[planDestination] scrape failed:", String(url).slice(0, 80), err.message);
    return record("unreachable", [
      note(
        "plan_destination_unreachable",
        "warn",
        "Blot couldn't open your landing page",
        `Nothing loaded from ${url} just now. That can mean the page is down or broken, or just that it blocks automated visits, so it isn't proof of a problem. Open it yourself and confirm it loads and sells what these ads promise before you launch.`,
      ),
    ]);
  }
  // A dead destination, caught BEFORE the ads run rather than after they've spent. A 404 comes
  // back as a perfectly readable page — Shopify's is over a thousand characters of store header,
  // search box and product links — so without the status this reads the 404 template and reports
  // findings about it, and the plan launches pointing at a page that cannot sell anything.
  if (isDeadPage(text)) {
    return record("dead", [
      note(
        "plan_destination_dead",
        "critical",
        "Your landing page doesn't exist",
        `${url} returns ${text.http_status}, which means the address isn't there. Every click you pay for would land on a "page not found" screen, so nothing can convert. Fix the link before you launch.`,
      ),
    ]);
  }
  if (!text?.markdown) {
    return record("empty", [
      note(
        "plan_destination_empty",
        "warn",
        "Your landing page returned no readable content",
        `${url} loaded but Blot found no text on it. If the page builds itself in the browser that can be normal, but an empty page is also what a broken one looks like. Open it and confirm before you launch.`,
      ),
    ]);
  }

  const campaign = buildCampaignSummary(planData, objective);

  // One read, at whatever depth it is being run. `scraped` is the fetch the verdict is formed
  // from, `use` the screenshot sections when there are any. Vision costs a second and third paid
  // fetch plus roughly 14k tokens of images, so it is the ESCALATION below, never the default.
  const readPage = async (scraped, use) => {
    // The page ran past what we were given, either way it happened. This feeds `partialView`,
    // which is what stops the read calling something missing that it was simply never shown —
    // the exact failure that produced two false findings before the caps were aligned.
    const textCut = !!scraped.markdown_truncated;
    const images = [];
    for (const c of use) {
      c.tiles.forEach((t, i) => {
        // Each image is labelled so two runs of sections don't arrive as one undifferentiated
        // pile — the section number the model returns has to mean something.
        images.push({ type: "text", text: `${c.label} section ${i + 1} of ${c.tiles.length}:` });
        images.push({ type: "image", image: t });
      });
    }
    const { object } = await generateObjectWithFallback(use.length ? "premium" : "fast", {
      schema: FindingsSchema,
      system: buildSystemPrompt(campaign, use.map((c) => c.key), textCut || use.some((c) => c.truncated)),
      messages: [{
        role: "user",
        content: [
          {
            type: "text",
            text: [
              buildCampaignContextBlock(campaign),
              "",
              `## THE DESTINATION PAGE (${url})`,
              use.length
                ? use
                  .map((c) => `The page ON A ${c.label}: ${c.tiles.length} section${c.tiles.length === 1 ? "" : "s"} of about one screen each, labelled "${c.label} section 1..${c.tiles.length}" (section 1 is what a visitor sees before scrolling)${c.truncated ? ", and the page continues past the last one" : ""}.`)
                  .join("\n") + "\nThe page text follows, in page order."
                : "You have the page text only, in page order.",
              // Same honesty for the words as for the pictures. The text is cut to the top of the
              // page, and on a text-only read there are no screenshots covering the rest.
              textCut
                ? use.length
                  ? "The page text below is cut off at the top of the page. The screenshots cover the rest."
                  : "The page text below is cut off at the top of the page, and you have nothing covering the rest of it. Judge only what you were given."
                : "",
              "",
              scraped.markdown,
            ].filter(Boolean).join("\n"),
          },
          ...images,
        ],
      }],
      maxTokens: 1100,
    });
    return object?.findings || [];
  };

  dogfoodLog(
    `[BLOT DOGFOOD] plan destination check: read ${url} (${text.markdown.length} chars of text, no screenshot)`
      + ` — checking against: ${JSON.stringify(campaign)}`,
  );

  // Which read produced the verdict, and what the verdict was formed from. "Clean" is
  // indistinguishable from "the read died and found nothing" unless the log says which ran.
  let readMode = "TEXT";
  // null, not [], so a read that DIED stays distinguishable from a read that found nothing.
  let findings = null;
  try {
    findings = await readPage(text, []);
  } catch (err) {
    console.warn("[planDestination] text read failed:", err.message);
  }

  // ── Escalate to eyes, on doubt only ────────────────────────────────────────
  // Two triggers, and both are about the text read being UNABLE TO ANSWER rather than about the
  // page looking bad. A page with a weak hero and a buried price never gets here, because
  // neither of those changes what the owner should do in the next minute.
  //
  //   THIN. Almost no text came back, so this page builds itself in the browser and the read was
  //   working from nothing. This is the page vision exists for.
  //
  //   AN UNCONFIRMED ABSENCE. Presence in the text is strong evidence. Absence is weak: the
  //   scrape asks for main content only, so a sticky buy bar, a price in a widget, or a form in
  //   an iframe can be missing from the text and in plain sight on the page. Blot may SUSPECT
  //   "there is no way to buy" from words alone. It may never SAY it without looking. Telling
  //   an owner their working store has no checkout is worse than anything this check prevents.
  const thin = text.markdown.length < THIN_MARKDOWN_CHARS;
  const suspected = (findings || []).filter(isUnconfirmedAbsence);

  if (thin || suspected.length) {
    const why = thin
      ? `the page returned only ${text.markdown.length} chars of text, so it renders in the browser`
      : `it suspects something is missing and won't say so without looking: ${suspected.map((f) => f.issue).join(" / ")}`;
    dogfoodLog(`[BLOT DOGFOOD] plan destination check: LOOKING at ${url} because ${why}`);
    try {
      const seen = await scrapeLandingPage(url);
      // Both viewports. A page can be clean on a phone and broken wide, or the reverse.
      const captures = presentViewports(seen.viewports).map((key) => ({
        key,
        label: key === "mobile" ? "PHONE" : "DESKTOP",
        tiles: seen.viewports[key].tiles.slice(0, PAGE_SECTION_CAP),
        // Cut EITHER by the tiler (a page taller than that viewport's ceiling) or by the slice
        // above. Both mean the same to the model: the page runs past the last section it got.
        truncated: !!seen.viewports[key].tiles_truncated || seen.viewports[key].tiles.length > PAGE_SECTION_CAP,
      }));
      // The visual read REPLACES the text one rather than adding to it. It saw everything the
      // text read saw plus the page itself, so keeping both would double-report.
      findings = await readPage(seen, captures);
      readMode = `VISION (${captures.map((c) => c.key).join(" + ") || "no screenshot came back"})`;
    } catch (err) {
      console.warn("[planDestination] escalation to a visual read failed:", err.message);
      // The page opened but Blot never managed to judge it at all.
      if (findings === null) return record("unjudged");
      // It could not go and look, so the absences it only suspected are dropped rather than
      // reported. The safety rule holds whether the escalation was skipped or failed.
      findings = findings.filter((f) => !isUnconfirmedAbsence(f));
      readMode = "TEXT (couldn't look at the page)";
    }
  } else if (findings === null) {
    // Read died and there was no reason to go look. The page opened, so there's no page problem
    // to raise — record that Blot couldn't judge it rather than claiming a clean read it never did.
    return record("unjudged");
  }

  // The "clean page" result is the one you can't see from the UI, so name it explicitly.
  dogfoodLog(
    findings.length
      ? `[BLOT DOGFOOD] plan destination check [${readMode}]: ${findings.length} finding(s) on ${url}:\n`
        + findings.map((f) => `  - [${f.severity}] ${f.issue} → ${f.fix}`).join("\n")
      : `[BLOT DOGFOOD] plan destination check [${readMode}]: page read CLEAN, no findings (${url})`,
  );

  // The cap and the clamp live HERE, where going over costs a trimmed sentence rather than the
  // whole read. `severity` is matched case-insensitively because models return "Critical" and
  // "High" as readily as "critical", and an exact === quietly downgraded every one of them.
  const kept = findings.slice(0, MAX_FINDINGS).map((f) => ({
    severity: isCritical(f) ? "critical" : "warn",
    issue: clampSentence(f.issue),
    fix: clampSentence(f.fix),
  }));

  return {
    notes: kept.map((f, i) =>
      note(
        `plan_destination_check_${i}`,
        f.severity,
        f.issue,
        `${f.fix} (Checked ${url} before launch.)`,
      ),
    ),
    // The record the Review step reads. `clean` is the whole point of stamping this: it is the
    // one outcome that leaves no other trace anywhere in the product.
    check: {
      url,
      status: kept.length ? "issues" : "clean",
      checked_at: new Date().toISOString(),
      findings: kept,
    },
  };
}
