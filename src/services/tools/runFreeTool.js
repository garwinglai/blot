/**
 * The free tools' one entry point: verified run in, finished report out.
 *
 * ⚠️ EVERY TOOL READS THE BUSINESS FIRST, INCLUDING THE TWO THAT LOOK LIKE THEY
 * DO NOT NEED IT. An ad critique that does not know what the company sells grades
 * a skincare ad and a B2B software ad against the same instincts, and a page audit
 * without it once read a free-trial signup as a checkout and told the owner to put
 * $59/month on the first screen. It is one page and about four seconds — the
 * cheapest quality upgrade available to any of the three.
 *
 * ⚠️ THE IDENTITY READ IS NEVER FATAL. It is context, not the analysis. A site
 * behind Cloudflare that refuses our fetcher should cost the owner a slightly less
 * grounded read, never the read itself, so every failure here degrades to null and
 * the tool runs on.
 *
 * ⚠️ NOTHING IN HERE CHECKS WHETHER THE CALLER IS ALLOWED TO SPEND. By the time
 * this is called the token has been verified and the row claimed exactly once
 * (freeToolStore.claimRun does that in a single UPDATE ... WHERE status='pending'),
 * so this module's job is to run, not to authorize.
 */

import { auditLandingPage } from "@/services/analysis/onDemand/auditLandingPage";
import { PAGE_SITUATIONS } from "@/services/analysis/onDemand/pageAnalysisBrief";
import { FREE_TOOL_SHOTS_BUCKET } from "@/services/analysis/onDemand/pageShots";
import { createAdminClient } from "@/services/database/admin";
import { readBusinessIdentity } from "@/services/brand/readBusinessIdentity";
import { findReusableIdentity } from "@/lib/tools/freeToolStore";
import { normalizeResult } from "@/lib/tools/resultShape";
import { critiqueAdCreative } from "./critiqueAdCreative";
import { diagnoseCampaign } from "./diagnoseCampaign";

/**
 * The identity in the shape auditLandingPage's `business` param expects.
 *
 * The light read gives a name and a sentence; it does not give an industry or an
 * audience, and inventing either from a homepage summary would be putting a guess
 * where a record belongs.
 */
function toBusiness(identity) {
  if (!identity) return null;
  return {
    name: identity.name || null,
    what_they_do: identity.one_liner || null,
    industry: null,
    who_they_sell_to: null,
  };
}

/**
 * The homepage behind whatever URL they gave us.
 *
 * ⚠️ THE BUSINESS IS READ FROM THE HOMEPAGE, NEVER FROM THE PAGE BEING JUDGED.
 * The landing page tool now takes a single URL, so an owner pastes
 * acme.com/products/serum and that IS the page under analysis. Reading the
 * business context off that same page would hand the audit a description written
 * from the page it is checking, and its match check would prove only that the
 * page agrees with itself — the precise failure readBusinessIdentity was added to
 * prevent. The origin is a different page with the answer we actually want:
 * what this company sells, in general.
 *
 * Falls back to the URL unchanged if it will not parse, which cannot happen here
 * (it is SSRF-checked upstream) but costs nothing to be safe about.
 */
export function homepageOf(url) {
  try {
    return new URL(url).origin;
  } catch {
    return url;
  }
}

async function resolveIdentity(url, onProgress) {
  const websiteUrl = homepageOf(url);

  /**
   * ⚠️ ANNOUNCED BEFORE THE LOOKUP, NOT AFTER IT. This used to report nothing
   * until `findReusableIdentity` had come back, so the first thing the visitor
   * ever heard from the server was gated behind a database round trip — on top of
   * the POST and the run route's own claim. The page sat with nothing marked in
   * progress for seconds and read as a hang.
   */
  onProgress({ step: "business", status: "Reading your website" });

  // Somebody already had this domain read this week. What a company sells does
  // not change in a week, and this is the same judgement leadStore makes about
  // pages rather than a cache for its own sake.
  const reused = await findReusableIdentity(websiteUrl).catch(() => null);
  if (reused) {
    onProgress({ step: "business", status: `Read ${reused.name || "your website"}`, done: true });
    return reused;
  }
  const read = await readBusinessIdentity(websiteUrl).catch((err) => {
    console.warn("[runFreeTool] identity read threw:", err.message);
    return { ok: false };
  });

  if (!read.ok) {
    // Named rather than silent: the report says what Blot did and did not know,
    // and "I couldn't open your website" is a fact the reader can act on.
    onProgress({ step: "business", status: "Couldn't read your website, carrying on", done: true });
    return null;
  }

  onProgress({ step: "business", status: `Read ${read.identity.name || "your website"}`, done: true });
  return read.identity;
}

async function runLandingPage({ input, identity, runId, onProgress, abortSignal }) {
  onProgress({ step: "analysis", status: "Opening your page on a phone and a desktop" });

  const audit = await auditLandingPage({
    url: input.page_url,
    // No product record exists for a stranger, so the match check compares the
    // page against the objective and the business rather than against a price we
    // do not have. Sending a price read off the page would prove only that the
    // page agrees with itself.
    product: null,
    objective: input.objective || null,
    business: toBusiness(identity),
    situation: PAGE_SITUATIONS.OWNER_ASKED,
    /**
     * ⚠️ THE PICTURES ARE KEPT, AND THEY HAVE TO BE. Firecrawl's own screenshot
     * links die within days while the report lives for thirty, so a report opened
     * a week after it was emailed would show "the price is below the fold" with
     * nothing behind it. A claim the owner cannot check is worth less than no
     * claim. Same lesson the product's page-shots bucket already learned.
     *
     * ⚠️ THE RUN ID IS THE FOLDER, WHERE A SIGNED-IN AUDIT WOULD PUT A USER ID.
     * There is no user here, and the shots belong to exactly one run — which is
     * also what the report route checks before serving one.
     *
     * ⚠️ ADMIN CLIENT, BECAUSE THERE IS NO SESSION TO WRITE THROUGH. The bucket
     * is private with no policies, so the secret key is the only way in and the
     * only way out; nothing reaches these blobs except through the token-checked
     * route.
     */
    storage: runId
      ? { supabase: createAdminClient(), userId: runId, bucket: FREE_TOOL_SHOTS_BUCKET }
      : null,
    // No account to bill. The spend is ours and it is capped by the caller's rate
    // limits plus the email verification that had to pass to get here at all.
    meter: undefined,
    abortSignal,
  });

  onProgress({ step: "analysis", status: "Read your page", done: true });
  return audit;
}

/**
 * @param {object} args
 * @param {string} args.tool             'landing_page' | 'ad' | 'campaign'
 * @param {string} args.runId            the row's id; becomes the screenshot folder
 * @param {string} args.websiteUrl       already validated and SSRF-checked
 * @param {object} args.input            the row's stored `input`
 * @param {string} [args.uploadPath]     bucket key of the ad or CSV, when there is one
 * @param {(e: object) => void} [args.onProgress]
 * @param {AbortSignal} [args.abortSignal]
 */
export async function runFreeTool({ tool, runId, websiteUrl, input = {}, uploadPath = null, onProgress = () => {}, abortSignal }) {
  const identity = await resolveIdentity(websiteUrl, onProgress);

  let raw;
  if (tool === "landing_page") {
    raw = await runLandingPage({ input, identity, runId, onProgress, abortSignal });
  } else if (tool === "ad") {
    raw = await critiqueAdCreative({ input, identity, uploadPath, onProgress, abortSignal });
  } else if (tool === "campaign") {
    raw = await diagnoseCampaign({ input, identity, uploadPath, onProgress, abortSignal });
  } else {
    throw new Error(`Unknown tool: ${tool}`);
  }

  // A dead page or an unreadable file is a real answer, not a crash — it is
  // reported to the owner as the finding it is. Only the shape is normalized.
  return normalizeResult(tool, {
    ...raw,
    business: identity
      ? { name: identity.name, one_liner: identity.one_liner, source_url: identity.source_url }
      : null,
  });
}
