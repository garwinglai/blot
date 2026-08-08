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
 * decides. Text-only by design — no screenshot tiles — to keep it cheap enough to run on every
 * build. That bounds what it may claim: the prompt forbids layout/above-the-fold verdicts.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { scrapeLandingPage, isWebUrl, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";
import { buildPageAnalysisBrief, buildCampaignContextBlock, PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { getPlanLandingUrl, getPlanProduct, getPlanProductName } from "./planAccessors";

const MAX_FINDINGS = 3;
const PAGE_TEXT_CHARS = 6000;
const MODEL_TILE_CAP = 6;

/**
 * Does this objective send clicks to a page the owner controls? Native lead forms don't, so
 * there is nothing to open.
 *
 * Read against the objective the STRATEGIST settled on (resolvePlanObjective), never the one
 * the model passed in — those legitimately differ (honor-but-advise, upper-funnel inference),
 * and reading the wrong one decides this question about a campaign that isn't being built.
 */
export function planUsesWebsiteDestination(objective) {
  return objective === "SALES" || objective === "TRAFFIC";
}

const FindingsSchema = z.object({
  findings: z
    .array(
      z.object({
        issue: z.string().max(200).describe("What is wrong, in plain language, citing what you actually saw on the page."),
        fix: z.string().max(200).describe("The specific change the owner should make before launching."),
        severity: z.string().describe("'critical' only if the page cannot work for this campaign at all, else 'warn'."),
        // Which screenshot section this is about, so the owner can be SHOWN the spot instead of
        // hunting for it. Section granularity on purpose: vision models are unreliable at pixel
        // coordinates and reliable at "which of these images".
        // Plain `.optional()`, never `.nullable().optional()`: providers running strict
        // structured-output modes reject that combination with a 400, and the router treats a
        // 400 as a request error rather than something to retry on the next model.
        section: z
          .number()
          .optional()
          .describe("The screenshot section number this finding is about (1 = above the fold). Omit if it applies to the whole page, or if you were given no screenshot."),
      }),
    )
    .max(MAX_FINDINGS),
});

// The shared professional standard, plus the bit that is specific to this surface: it returns
// STRUCTURED findings for the Review page rather than prose, and it grades severity.
function buildSystemPrompt(campaign, hasVision) {
  return [
    buildPageAnalysisBrief({ situation: PAGE_SITUATIONS.PRE_LAUNCH, campaign, hasVision }),
    "",
    "OUTPUT:",
    `- At most ${MAX_FINDINGS} findings, most costly first. An empty array is the common answer.`,
    "- 'critical' means this campaign cannot work against this page at all: it sells something else, there is no way to convert, or the page is broken. Everything else is 'warn'.",
    "- Set `section` to the screenshot section the finding is about (1 = above the fold). The owner gets shown that exact slice of their page, so it has to be the section you actually saw it in.",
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
    return `FACT: you opened ${check.url} before building and it sells what these ads promise. Mention it in passing, in your own words, one line at most. Don't list what you checked and don't dwell on it.`;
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
  dogfoodLog(
    `[BLOT DOGFOOD] plan destination check: opened ${url} (${scraped.markdown.length} chars of text,`
      + ` ${scraped.tiles?.length || 0} screenshot section(s)) — checking against: ${JSON.stringify(campaign)}`,
  );
  // Blot SEES the page here, it doesn't just read the text. The screenshot was already being
  // fetched and thrown away, so this costs no extra request — and half of what decides whether
  // a page converts (what's above the fold, what's buried, whether the action is obvious) is
  // invisible in markdown.
  const tiles = (scraped.tiles || []).slice(0, MODEL_TILE_CAP);

  // One read, with or without the screenshot. Vision is an ENHANCEMENT: if a provider rejects
  // the image parts or the schema it must not take the whole check down with it, which is
  // exactly what happened on first dogfood — the owner got "couldn't finish reading it" and no
  // analysis at all, when the text read would have worked fine. So the caller degrades.
  const readPage = async (withVision) => {
    const useTiles = withVision ? tiles : [];
    const { object } = await generateObjectWithFallback(withVision ? "premium" : "fast", {
      schema: FindingsSchema,
      system: buildSystemPrompt(campaign, useTiles.length > 0),
      messages: [{
        role: "user",
        content: [
          {
            type: "text",
            text: [
              buildCampaignContextBlock(campaign),
              "",
              `## THE DESTINATION PAGE (${url})`,
              useTiles.length
                ? `The full-page screenshot is attached in ${useTiles.length} top-to-bottom section${useTiles.length === 1 ? "" : "s"} (section 1 = above the fold). The page text follows, in page order.`
                : "You have the page text only, in page order.",
              "",
              scraped.markdown.slice(0, PAGE_TEXT_CHARS),
            ].filter(Boolean).join("\n"),
          },
          ...useTiles.map((t) => ({ type: "image", image: t })),
        ],
      }],
      maxTokens: 900,
    });
    return object?.findings || [];
  };

  let findings = [];
  // Which read actually produced the verdict. "Clean" is indistinguishable from "the vision
  // call died and the text pass found nothing" unless the log says which one ran.
  let readMode = tiles.length > 0 ? "VISION" : "TEXT (no screenshot)";
  try {
    findings = await readPage(tiles.length > 0);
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
        + findings.map((f) => `  - [${f.severity}] §${f.section ?? "?"} ${f.issue} → ${f.fix}`).join("\n")
      : `[BLOT DOGFOOD] plan destination check [${readMode}]: page read CLEAN, no findings (${url})`,
  );

  const kept = findings.slice(0, MAX_FINDINGS).map((f) => ({
    severity: f.severity === "critical" ? "critical" : "warn",
    issue: f.issue,
    fix: f.fix,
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
      findings: kept,
    },
  };
}
