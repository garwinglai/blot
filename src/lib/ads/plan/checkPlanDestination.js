/**
 * checkPlanDestination — OPEN the page the ads will point at, BEFORE the owner approves.
 *
 * Blot would otherwise push a campaign at a destination it has never looked at: the URL rides
 * through the plan as a string and nothing ever fetches it. That is the one check an agency
 * always does, and it is the cheapest money Blot can save — a dead link or a page selling
 * something else wastes the entire budget no targeting or creative can rescue.
 *
 * ⚠️ THIS FILE NO LONGER READS PAGES. It used to carry its own reader: a text-only fetch, its own
 * findings schema, its own severity rubric, and an escalation to vision on doubt. That reader is
 * gone and this now delegates to auditLandingPage — the same engine the Landing Page panel runs —
 * through pageAuditStore. What is left here is the part that is genuinely about a PLAN: which URL
 * these ads point at, whether there is a page at all, and how a page read turns into the notes on
 * the brief the owner approves.
 *
 * ⚠️ AND THAT IS A REVERSAL OF A DELIBERATE DECISION, so here is why it is safe now. Vision-first
 * at build time was tried and retired, because it paid for the expensive read on every build to
 * produce, most of the time, layout advice arriving at the exact moment the owner is least able to
 * act on it: thumb over the Launch button, told in the same breath that none of it blocks the
 * launch. Advice like that teaches the owner to skim the channel it arrives on, and the one
 * finding that WAS fatal gets skimmed with it.
 *
 * TWO THINGS CHANGED. First, the advice now has somewhere to live: the read is stored as a real
 * landing_page_audits row, and the owner opens the whole thing from a pill above the message box
 * whenever they want it. Nothing is dumped into the launch moment — only the fatal findings and a
 * count reach the chat reply, exactly as before. Second, the read is REUSED. A page analysed in
 * the last week is not read again, so the common case (a second campaign for the same product)
 * costs nothing at all, which is a better trade than the cheap read it replaces.
 *
 * The old reader's rubric survives inside auditLandingPage — the two lists were already the same
 * five defects, because the audit's was adapted from this one.
 *
 * REUSE IS NEVER SILENT. The owner is the only person who knows whether they edited the page since,
 * so a reused read is named with its age in the reply and Blot offers to look again. That is what
 * makes a week-long window honest rather than a stale answer with a confident tone.
 *
 * WHERE IT SURFACES: Blot's own reply (buildDestinationCheckNote) at build time, the Review step's
 * advisories when the owner goes there, and — new — the full analysis behind the pill, which is the
 * only one of the three that carries the whole read rather than the launch-relevant slice of it.
 *
 * Fails open everywhere and never blocks: findings surface as decision_notes on the brief the
 * owner approves (same {key,severity,title,detail} shape as deriveClampNotes), so the owner
 * decides.
 *
 * The OUTCOME is stamped on the plan either way (`destination_check`), including a clean read,
 * because "your page is fine" and "nobody opened your page" have to look different to the owner.
 *
 * ⚠️ NOT RUN FOR A CAMPAIGN THE OWNER BUILDS BY HAND. This is reached only from
 * proposePlanDocument, which is the Blot-authored path; a manual draft starts at seedManualPlan
 * (pure, no IO) and deliberately leaves every judgment to the owner, including this one.
 */

import { isWebUrl, normalizeWebUrl } from "@/services/analysis/onDemand/landingPage";
import { clampSentence } from "@/services/analysis/onDemand/pageAnalysisBrief";
import {
  resolvePageAudit,
  loadAuditBusiness,
  AUDIT_REUSE_WINDOW_MS,
} from "@/services/analysis/onDemand/pageAuditStore";
import { ROUTINE_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { ageInWords } from "@/lib/utils/ageInWords";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanProduct, getPlanProductName } from "./planAccessors";

/**
 * How many findings reach the launch moment. NOT how many were found — the whole read is stored
 * and one click away, so this is only about what is worth interrupting an owner with while their
 * thumb is over the Launch button. Criticals are never cut (see `keepForLaunch`); this caps the
 * rest.
 */
const MAX_FINDINGS = 3;
// clampSentence + FINDING_CHARS moved to pageAnalysisBrief, where every surface that turns a page
// read into findings can reach them. Re-exported here because this file is where they used to live.
export { clampSentence };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

// Models return "Critical" and "High" as readily as "critical", and an exact === quietly
// downgraded every one of them.
export function isCritical(f) {
  return /^critical$/i.test(String(f?.severity || "").trim());
}

/**
 * Which of the read's findings interrupt the launch.
 *
 * ⚠️ EVERY CRITICAL SURVIVES, WHATEVER THE CAP. A flat slice(0, 3) on a page with four fatal
 * defects drops one of them, and "the campaign cannot work against this page" is not a thing to
 * lose to a display limit. The cap applies to the rest, which is where it belongs: those are worth
 * saying and not worth crowding out the launch decision, and the full list is one click away in
 * the analysis either way.
 */
export function keepForLaunch(findings, cap = MAX_FINDINGS) {
  const criticals = findings.filter(isCritical);
  const rest = findings.filter((f) => !isCritical(f));
  return [...criticals, ...rest].slice(0, Math.max(cap, criticals.length));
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

  // FACTS ONLY. Nothing below says how long the reply should be, which findings to lead with, or
  // what to hold back. Earlier versions did all three — "tell them in one line", "don't list the
  // smaller ones, say you have them" — and two things went wrong. The reply came out recited,
  // because an instruction that specific is easier to follow than to absorb. And the rule about
  // withholding overrode Blot's own read of whether THIS owner, in THIS conversation, wanted the
  // smaller notes. Blot is holding the conversation; it is better placed to judge that than a
  // function that has never seen it.
  //
  // What Blot genuinely cannot work out is the state of the product around it: which surfaces
  // carry this, and whether the owner can go and read the whole thing. Those are facts about the
  // world rather than sentences to write, so they belong here.
  //
  // ⚠️ THE PILL IS NAMED ONLY WHEN THERE IS A ROW BEHIND IT. Telling an owner to press a button
  // that is not on their screen — which is what happens on a read that never got stored — is worse
  // than saying nothing, because the next true instruction gets the same credence.
  const OPENABLE = check.audit_id
    ? " The whole analysis is saved, and they open it with the \"View Page Analysis\" button just above the message box, which shows every finding on the part of the page it is about."
    : "";
  const SURFACE = `Nothing in the chat shows the owner any of this on its own — your reply is the only place they hear it.${OPENABLE} The Review step before launch lists all of it whenever they go there.`;

  /**
   * ⚠️ THE AGE OF A REUSED READ IS THE OWNER'S DECISION TO MAKE, NOT BLOT'S. Blot cannot know
   * whether they edited the page since, and a week-old read presented as a fresh one is the exact
   * failure that would make them stop believing the check. So a reused read always says how old it
   * is and always offers to look again.
   *
   * ⚠️ AND THIS NAMES THE ASK OUTRIGHT, WHICH THE REST OF THIS FUNCTION DELIBERATELY DOES NOT.
   * The FACTS-ONLY rule below is about the FINDINGS: how many to lead with, how long the reply
   * should be, what to hold back — judgments Blot is holding the conversation and better placed to
   * make. Whether the owner is asked a question is not one of those. Shipped as a soft fact ("that
   * question is worth putting to them") it was simply dropped: live on nomohaus.com the build
   * reused a 92-minute-old read and opened with "three things I caught on your landing page", which
   * reads as a fresh look at a page nothing had opened in an hour and a half.
   */
  /**
   * ⚠️ THE CORRECTION HAS TO COME FIRST, NOT AS A CAVEAT AFTER THE FINDINGS. This opened with "you
   * read {url} before building this" in both cases and put the reuse disclosure at the end, and the
   * model read it the way anyone reads: top down, taking the lead sentence as the frame. Live on
   * nomohaus.com it opened its reply with "three things I caught on your landing page" — the exact
   * claim the first sentence had licensed and the last one was supposed to take back.
   */
  const age = ageInWords(check.analyzed_at, check.checked_at);
  /**
   * ⚠️ NOTHING HERE VERIFIES THE PAGE IS STILL CURRENT, AND IT CANNOT BE MADE TO CHEAPLY. A probe
   * that re-scraped the text and compared `content_hash` was built and removed the same hour: a
   * real store's page text is not deterministic between reads (see landingPage.js). So the age is
   * stated, the question is asked, and neither may be dressed up as a check that happened.
   *
   * ⚠️ THIS SENTENCE IS BEST-EFFORT AND THE MODEL HAS DROPPED IT THREE TIMES. The disclosure that
   * MUST hold is the one on the pill and in the report, which is deterministic. Do not add a fourth
   * wording here expecting a different result.
   */
  const LEAD = check.reused
    ? `you did NOT open ${check.url} this time. You built this against the analysis you already had, read ${age}, and nothing has looked at the page since`
    : `you read ${check.url} before building this`;

  const REUSED = check.reused
    ? " Only the owner knows whether they have changed the page since. Ask them, and offer to read it again — a fresh read is one call to analyze_landing_page with reanalyze true."
    : "";

  if (check.status === "clean") {
    return `FACT: ${LEAD}. It sells what these ads promise and you found nothing wrong with it.${REUSED} ${SURFACE}`;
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
    /**
     * ⚠️ "AND NOTHING ELSE" IS A CLAIM, AND IT IS ONLY TRUE WHEN THIS IS THE WHOLE READ. The
     * launch slice keeps every critical but caps the rest (keepForLaunch), so a thorough read of a
     * weak page can hold more than arrives here. Said unconditionally, Blot states a count as if
     * it were everything, and the owner who opens the analysis finds findings Blot never mentioned
     * and reasonably wonders what else it decided not to say. The count is a fact either way; what
     * changes is which count it is.
     */
    const scope = check.total_findings > all.length
      ? ` — the ones that bear on the launch, out of ${check.total_findings} in the full analysis`
      : ", and nothing else";
    return `FACT: ${LEAD}. You found ${count}${scope}:\n${list}\nNone of it blocks the launch — pushing is the owner's call either way.${REUSED} ${SURFACE}`;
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

// The age of a reused read, shared with the pill and the report so all three say the same thing.
// Re-exported because this file is where it used to live.
export { ageInWords };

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
 * @param {Object} [params.supabase]              the caller's client. Absent, the page is still
 *   read and judged — nothing is stored, so there is no analysis to open afterwards and no read
 *   to reuse next time.
 * @param {string} [params.userId]
 * @param {Object} [params.business]              brand profile for the business-model read, when
 *   the caller already has it loaded. Fetched here when it doesn't.
 * @param {Object} [params.meter]                 billing meter for the vision call
 * @returns {Promise<{ notes: Array<{key,severity,title,detail}>, check: Object|null }>}
 *   `notes` are the warnings appended to plan_data.decision_notes (what the reasoning tab and
 *   the chat reply read). `check` is the RECORD of what happened — stamped on the plan so the
 *   Review step can show the outcome even when the page was fine. A clean page produces zero
 *   notes, so without this record "checked, all good" is indistinguishable from "never ran".
 *   `check.audit_id` points at the stored analysis, which is what the chat pill opens.
 */
export async function checkPlanDestination({
  planData,
  businessUrl,
  usesWebsiteDestination,
  objective,
  onStart,
  supabase = null,
  userId = null,
  business = null,
  meter,
}) {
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
    /**
     * ⚠️ NAME WHICH SOURCE WAS EMPTY, NOT JUST THAT BOTH WERE. This branch is the one that hid a
     * real bug for a whole build cycle: `businessUrl` was arriving null on EVERY plan because its
     * caller read key names that do not exist on the objects it was handed (see
     * resolveBusinessHomepage), and the log said only "no landing URL and no business URL" — which
     * reads as a fact about the account rather than a fact about the code. A log that names the two
     * sources separately makes "the business has no website" and "the lookup is broken" different
     * sentences. deriveClampNotes now raises this to the owner too, so it is no longer silent
     * anywhere.
     */
    dogfoodLog(
      "[BLOT DOGFOOD] plan destination check: SKIPPED — nothing to open."
      + `\n  plan product page: ${getPlanLandingUrl(planData) || "NONE (product_focus is " + (getPlanProduct(planData) ? "set but has no landing_url" : "null") + ")"}`
      + `\n  business homepage: ${businessUrl || "NONE (resolveBusinessHomepage found no url on businessProfile or brandKit)"}`,
    );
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
  const checkedAt = () => new Date().toISOString();
  const record = (status, notes = [], extra = {}) => ({
    notes,
    check: { url, status, checked_at: checkedAt(), findings: [], ...extra },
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

  // What the ads sell and promise, from the PLAN. This is the grounding that makes the read a
  // match check rather than generic advice — the page can only be caught contradicting a price
  // that came from somewhere other than the page.
  const campaign = buildCampaignSummary(planData, objective);
  const productId = getPlanProduct(planData)?.product_id || null;

  let result;
  try {
    result = await resolvePageAudit({
      supabase,
      userId,
      url,
      product: campaign,
      // ⚠️ ONLY WHEN IT IS THE ROW'S OWN ID. product_focus.product_id has held the Shopify id on
      // older plans, and filing an audit under one would either fail the foreign key or, worse,
      // point at somebody else's row. A null here costs the analysis its product link and nothing
      // else — the match check ran off `campaign` above regardless.
      productId: productId && UUID_RE.test(productId) ? productId : null,
      business: business || (await loadAuditBusiness(supabase, userId)),
      objective,
      meter,
      /**
       * ⚠️ THE SHORT SPEED WAIT, BECAUSE NOBODY HERE CAME TO LOOK AT A PAGE. The panel holds for a
       * cold PageSpeed pass because the owner clicked Analyze and is watching it. Here they are
       * waiting on a CAMPAIGN, and a report with no speed section is a better trade than a build
       * that takes half a minute longer to arrive.
       */
      speedWait: ROUTINE_WAIT_MS,
    });
  } catch (err) {
    // The page opened or it didn't, but Blot never got a verdict. Record the miss rather than
    // claiming a clean read it never did — and never take the build down with it.
    console.warn("[planDestination] page analysis failed:", err.message);
    return record("unjudged");
  }

  const { audit, row, reused, unchanged, changedSince } = result;
  const auditFields = {
    audit_id: row?.id || null,
    reused,
    analyzed_at: row?.created_at || checkedAt(),
    // What the freshness probe established. true = the page's words are provably identical to when
    // it was read; null = nothing could be established, so nothing may be claimed. Never false on a
    // reuse — a changed page is re-read, not reused.
    unchanged: reused ? unchanged ?? null : null,
    // This read happened BECAUSE the stored one had gone out of date, rather than because there was
    // nothing to reuse. Worth saying: it is the system catching an edit the owner never mentioned.
    changed_since: !reused && !!changedSince,
  };

  if (!audit || audit.status === "unreachable") {
    return record("unreachable", [
      note(
        "plan_destination_unreachable",
        "warn",
        "Blot couldn't open your landing page",
        `Nothing loaded from ${url} just now. That can mean the page is down or broken, or just that it blocks automated visits, so it isn't proof of a problem. Open it yourself and confirm it loads and sells what these ads promise before you launch.`,
      ),
    ], auditFields);
  }

  // A dead destination, caught BEFORE the ads run rather than after they've spent. A 404 comes
  // back as a perfectly readable page — Shopify's is over a thousand characters of store header,
  // search box and product links — so without the status the read reports findings about the 404
  // template and the plan launches pointing at a page that cannot sell anything.
  if (audit.status === "dead") {
    return record("dead", [
      note(
        "plan_destination_dead",
        "critical",
        "Your landing page doesn't exist",
        `${url} doesn't exist, which means every click you pay for would land on a "page not found" screen, so nothing can convert. Fix the link before you launch.`,
      ),
    ], auditFields);
  }

  if (audit.status !== "ok") return record("unjudged", [], auditFields);

  const all = audit.findings || [];
  // The launch-relevant slice, in the shape the Review step and the notes already read. The full
  // list — with its page coordinates, its effort estimates and everything Blot said was working —
  // lives on the audit row the pill opens, which is why nothing here needs to grow.
  const kept = keepForLaunch(all).map((f) => ({
    severity: isCritical(f) ? "critical" : "warn",
    issue: clampSentence(f.issue),
    fix: clampSentence(f.fix),
  }));

  dogfoodLog(
    `[BLOT DOGFOOD] plan destination check [${
      reused
        ? `REUSED a stored analysis — page wording ${unchanged === true ? "VERIFIED unchanged" : "could NOT be verified"}`
        : `FRESH analysis${changedSince ? " (the stored one was out of date: the page had been edited)" : ""}`
    }]: `
      + (kept.length
        ? `${kept.length} of ${all.length} finding(s) raised at launch on ${url}:\n`
          + kept.map((f) => `  - [${f.severity}] ${f.issue} → ${f.fix}`).join("\n")
        : `page read CLEAN, no findings (${url})`)
      + `\n  analysis row: ${row?.id || "NOT STORED — no pill will show"}`,
  );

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
      checked_at: checkedAt(),
      findings: kept,
      // How many the read actually produced, so the reply can say it is showing a slice without
      // having to carry the ones it isn't showing.
      total_findings: all.length,
      ...auditFields,
    },
  };
}
