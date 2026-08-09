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
 * Fails open everywhere and never blocks: findings surface as decision_notes on the brief the
 * owner approves (same {key,severity,title,detail} shape as deriveClampNotes), so the owner
 * decides. Blot SEES the page (the screenshot was already being fetched for the scrape), with a
 * text-only read as the fallback when a provider rejects the image parts — the brief drops its
 * layout claims in that case rather than guessing at them.
 *
 * The OUTCOME is stamped on the plan either way (`destination_check`), including a clean read,
 * because "your page is fine" and "nobody opened your page" have to look different to the owner.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";
import { buildPageAnalysisBrief, buildCampaignContextBlock, presentViewports, PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { PAGE_SECTION_CAP, normalizeViewport } from "@/services/analysis/onDemand/imageBytes";
import { canReuseDestinationCheck } from "./reuseDestinationCheck";
import { findPriorDestinationCheck } from "./priorDestinationCheck";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanProduct, getPlanProductName } from "./planAccessors";

const MAX_FINDINGS = 3;
const PAGE_TEXT_CHARS = 6000;
// Generous, because this is a backstop against a runaway paragraph breaking the card layout, not
// the style rule. The style rule lives in the schema's description, where overshooting it costs
// nothing. Cuts at a sentence end when there is one nearby, so a trimmed finding still reads as
// something Blot wrote rather than something that ran out of room.
const FINDING_CHARS = 320;

export function clampSentence(text, limit = FINDING_CHARS) {
  const s = String(text || "").trim();
  if (s.length <= limit) return s;
  const cut = s.slice(0, limit);
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return stop > limit * 0.6 ? cut.slice(0, stop + 1) : `${cut.trimEnd()}…`;
}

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
        issue: z.string().describe("What is wrong, in plain language, citing what you actually saw on the page. Aim for one sentence, under 200 characters."),
        fix: z.string().describe("The specific change the owner should make before launching. Aim for one sentence, under 200 characters."),
        severity: z.string().describe("'critical' only if the page cannot work for this campaign at all, else 'warn'."),
        // Which screenshot section this is about, so the owner can be SHOWN the spot instead of
        // hunting for it. Section granularity on purpose: vision models are unreliable at pixel
        // coordinates and reliable at "which of these images".
        // Plain `.optional()`, never `.nullable().optional()`: providers running strict
        // structured-output modes reject that combination with a 400, and the router treats a
        // 400 as a request error rather than something to retry on the next model.
        // Which DEVICE, then which screen of it. A section number without a device points the
        // owner at the wrong part of their page, because the numbering restarts per viewport.
        viewport: z
          .string()
          .optional()
          .describe("'mobile' or 'desktop' — which capture you saw this on. Omit only if it applies to both or to neither."),
        section: z
          .number()
          .optional()
          .describe("The screenshot section this finding is about, within THAT device's run of sections — section 1 is what a visitor sees before scrolling. Omit if it applies to the whole page, or if you were given no screenshot."),
      }),
    ),
});

// The shared professional standard, plus the bit that is specific to this surface: it returns
// STRUCTURED findings for the Review page rather than prose, and it grades severity.
function buildSystemPrompt(campaign, viewports) {
  return [
    buildPageAnalysisBrief({ situation: PAGE_SITUATIONS.PRE_LAUNCH, campaign, hasVision: viewports.length > 0, viewports }),
    "",
    "OUTPUT:",
    `- At most ${MAX_FINDINGS} findings, most costly first. An empty array is the common answer.`,
    "- 'critical' means this campaign cannot work against this page at all: it sells something else, there is no way to convert, or the page is broken. Everything else is 'warn'.",
    "- Set `viewport` to the device you saw it on and `section` to that device's section number (1 is what a visitor sees before scrolling). The owner gets shown that exact slice of their page, so both have to match where you actually saw it.",
  ].join("\n");
}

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
 * @param {Object} planData  final plan_data, carrying destination_check
 * @returns {string|null}
 */
export function buildDestinationCheckNote(planData) {
  const check = planData?.destination_check;
  if (!check?.url) return null;

  // These state the FACT and leave the wording alone. An earlier version handed over a sample
  // sentence and the model shipped it near-verbatim, which is how a reply starts sounding
  // recited instead of like Blot. Say what happened; let it speak.
  if (check.status === "clean") {
    // No instruction to mention it, and no line budget. The card on the plan already tells the
    // owner the page checked out, so ordering a sentence about it here bought a second copy of
    // the same receipt — and the instruction was doing the talking, not Blot. It knows the page
    // is good; whether that is worth a sentence depends on what they actually asked, which is
    // Blot's call to make in the moment and not something this function can decide in advance.
    // Reused reads say so. Blot claiming it "just opened" a page it last looked at on Tuesday is
    // a small lie that gets found out the moment the owner asks about something they changed
    // since, and it costs more trust than the sentence is worth.
    if (check.reused) {
      const when = String(check.checked_at || "").slice(0, 10);
      return `FACT: you last read ${check.url} on ${when} and it sold what these ads promise. You checked just now that the page's wording hasn't changed since, so you did not read it again. If they ask about the page, say when you last read it rather than implying you just did.`;
    }
    return `FACT: you opened ${check.url} before building and it sells what these ads promise. The owner can already see this on the plan, so only bring it up if it's relevant to what they asked.`;
  }

  if (check.status === "issues") {
    const list = (check.findings || []).map((f) => `- ${f.issue} (the fix: ${f.fix})`).join("\n");
    return `FACT: you opened ${check.url} before building and found this worth fixing before launch:\n${list}\nRaise it with them, worst-costing first, and note it doesn't block the launch. Stick to this list — don't add findings of your own.`;
  }

  const why = {
    unreachable: "it could not be opened, which can mean the page is down or just that it blocks automated visits",
    empty: "it loaded but had no readable text on it",
    not_a_web_page: "it is not a normal web address",
  }[check.status];
  // 'unjudged' lands here: Blot got the page but its own read failed. That's our miss, with
  // nothing for the owner to act on, so it stays off the chat and lives on the Review step only.
  if (!why) return null;

  return `You tried to open the landing page (${check.url}) before building and ${why}. Tell the user in one short line, and ask them to open it themselves and confirm it works before they launch.`;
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
 * @param {Object} [params.supabase]              server client, for the prior-check lookup
 * @param {string} [params.userId]                whose prior checks to look at. Without both of
 *   these the check simply always reads the page fresh, which is the old behavior.
 * @returns {Promise<{ notes: Array<{key,severity,title,detail}>, check: Object|null }>}
 *   `notes` are the warnings appended to plan_data.decision_notes (what the reasoning tab and
 *   the chat reply read). `check` is the RECORD of what happened — stamped on the plan so the
 *   Review step can show the outcome even when the page was fine. A clean page produces zero
 *   notes, so without this record "checked, all good" is indistinguishable from "never ran".
 */
export async function checkPlanDestination({ planData, businessUrl, usesWebsiteDestination, objective, onStart, supabase, userId }) {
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

  // ── Has Blot already read this exact page and found nothing wrong? ──────────
  // Owners point campaign after campaign at the same product page, and re-reading an unchanged
  // one buys a second copy of an answer Blot already has. Two paid screenshot fetches and a
  // vision call, per build, for "still fine".
  //
  // This does NOT trust the old answer blindly. It re-fetches the page's TEXT first (one cheap
  // fetch, no screenshot) and only reuses when the words come back identical, so every copy,
  // price, and offer edit still forces a fresh read. The remaining blind spot is a layout-only
  // change, which the 7-day ceiling in canReuseDestinationCheck bounds.
  //
  // Only after a CLEAN prior result, and only when there is one: if Blot found something last
  // time, it re-reads, because the owner may have fixed it and repeating a stale recommendation
  // is worse than the fetch it saves. And with no prior result there is nothing to compare
  // against, so the probe would be a fetch spent learning nothing.
  const prior = await findPriorDestinationCheck(supabase, userId, url);
  if (prior?.status === "clean") {
    const probe = await scrapeLandingPage(url, { viewports: ["mobile"], screenshots: false }).catch((err) => {
      console.warn("[planDestination] freshness probe failed, reading the page fresh:", err.message);
      return null;
    });
    if (canReuseDestinationCheck(prior, { url, contentHash: probe?.content_hash })) {
      dogfoodLog(
        `[BLOT DOGFOOD] plan destination check: REUSED the clean read of ${url} from ${prior.checked_at}`
          + " (page text is byte-identical) — no screenshot fetch, no model call",
      );
      // `reused` is what makes this honest downstream: the card and the chat line say Blot
      // checked the page on that date rather than implying it just looked.
      return { notes: [], check: { ...prior, url, reused: true } };
    }
  }

  let scraped = null;
  try {
    scraped = await scrapeLandingPage(url);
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

  if (!scraped?.markdown) {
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
  // Both viewports. A page can be clean on a phone and broken wide (or the reverse), and this is
  // the last check before the owner starts paying for clicks on both.
  const captures = presentViewports(scraped.viewports).map((key) => ({
    key,
    label: key === "mobile" ? "PHONE" : "DESKTOP",
    tiles: scraped.viewports[key].tiles.slice(0, PAGE_SECTION_CAP),
  }));
  dogfoodLog(
    `[BLOT DOGFOOD] plan destination check: opened ${url} (${scraped.markdown.length} chars of text,`
      + ` ${captures.map((c) => `${c.tiles.length} ${c.key}`).join(" + ") || "no"} section(s))`
      + ` — checking against: ${JSON.stringify(campaign)}`,
  );

  // One read, with or without the screenshots. Vision is an ENHANCEMENT: if a provider rejects
  // the image parts or the schema it must not take the whole check down with it, which is
  // exactly what happened on first dogfood — the owner got "couldn't finish reading it" and no
  // analysis at all, when the text read would have worked fine. So the caller degrades.
  const readPage = async (withVision) => {
    const use = withVision ? captures : [];
    const images = [];
    for (const c of use) {
      c.tiles.forEach((t, i) => {
        // Each image is labelled so two runs of sections don't arrive as one undifferentiated
        // pile — the section number the model returns has to mean something.
        images.push({ type: "text", text: `${c.label} section ${i + 1} of ${c.tiles.length}:` });
        images.push({ type: "image", image: t });
      });
    }
    const { object } = await generateObjectWithFallback(withVision ? "premium" : "fast", {
      schema: FindingsSchema,
      system: buildSystemPrompt(campaign, use.map((c) => c.key)),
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
                  .map((c) => `The page ON A ${c.label}: ${c.tiles.length} section${c.tiles.length === 1 ? "" : "s"} of about one screen each, labelled "${c.label} section 1..${c.tiles.length}" (section 1 is what a visitor sees before scrolling).`)
                  .join("\n") + "\nThe page text follows, in page order."
                : "You have the page text only, in page order.",
              "",
              scraped.markdown.slice(0, PAGE_TEXT_CHARS),
            ].filter(Boolean).join("\n"),
          },
          ...images,
        ],
      }],
      maxTokens: 1100,
    });
    return object?.findings || [];
  };

  let findings = [];
  // Which read actually produced the verdict. "Clean" is indistinguishable from "the vision
  // call died and the text pass found nothing" unless the log says which one ran.
  let readMode = captures.length > 0 ? `VISION (${captures.map((c) => c.key).join(" + ")})` : "TEXT (no screenshot)";
  try {
    findings = await readPage(captures.length > 0);
  } catch (err) {
    console.warn("[planDestination] vision read failed, retrying on text:", err.message);
    readMode = "TEXT (vision read failed)";
    try {
      findings = await readPage(false);
    } catch (err2) {
      // Both reads died. The page opened, so there's no page problem to raise — record that we
      // couldn't judge it rather than claiming a clean read we never did.
      console.warn("[planDestination] text read failed too:", err2.message);
      return record("unjudged");
    }
  }

  // The "clean page" result is the one you can't see from the UI, so name it explicitly.
  dogfoodLog(
    findings.length
      ? `[BLOT DOGFOOD] plan destination check [${readMode}]: ${findings.length} finding(s) on ${url}:\n`
        + findings.map((f) => `  - [${f.severity}] ${f.viewport || "?"} §${f.section ?? "?"} ${f.issue} → ${f.fix}`).join("\n")
      : `[BLOT DOGFOOD] plan destination check [${readMode}]: page read CLEAN, no findings (${url})`,
  );

  // The cap and the clamp live HERE, where going over costs a trimmed sentence rather than the
  // whole read. `severity` is matched case-insensitively because models return "Critical" and
  // "High" as readily as "critical", and an exact === quietly downgraded every one of them.
  const kept = findings.slice(0, MAX_FINDINGS).map((f) => ({
    severity: /^critical$/i.test(String(f.severity || "").trim()) ? "critical" : "warn",
    issue: clampSentence(f.issue),
    fix: clampSentence(f.fix),
    viewport: normalizeViewport(f.viewport),
    section: Number.isFinite(f.section) && f.section >= 1 ? f.section : null,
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
      // What the page SAID when this verdict was formed. The next build compares against it to
      // tell "same page" from "they changed something" for the price of one text fetch. Stamped
      // on findings too, even though a result with findings is never reused, so the record says
      // what was actually read rather than only what the cache needs.
      content_hash: scraped.content_hash || null,
      findings: kept,
    },
  };
}
