/**
 * The visitor's own lead row. Public: there is no account yet, by design.
 *
 *   POST   create (or re-answer step 1 on an existing cookie)
 *   GET    read
 *   PATCH  update the parts a browser owns — survey answers, brand corrections,
 *          the stage, the transcript
 *
 * ⚠️ The cookie is the authorization, with one bounded exception. GET and PATCH
 * resolve a token from an httpOnly cookie, and leadStore looks up by token and
 * nothing else, so no request can name a row it does not hold. POST also resumes
 * an abandoned session when the email AND the website both match (a second
 * device). Read the warning on findResumableLead before widening that.
 *
 * The rate limit lives on create because create comes first. One lead is one
 * analysis, and refusing the row is cheaper than refusing a crawl already paid for.
 */

import { NextResponse } from "next/server";
import { isBlockedBot } from "@/lib/security/botGate";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { clientIp, hashIp, readLeadToken, setLeadCookie } from "@/lib/onboarding/leadToken";
import {
  countRecentLeads, createLead, findResumableLead, getLead, publicLead, updateLead,
} from "@/lib/onboarding/leadStore";
import { accountExists } from "@/lib/auth/accountExists";
import { websiteHasAccount } from "@/lib/auth/websiteHasAccount";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const PER_IP_HOURLY = 3;
const PER_IP_DAILY = 15;

/**
 * Permissive on purpose. A strict pattern rejects addresses that work
 * (plus-tags, new TLDs, unicode locals), and the only thing we do with this is
 * write to it later — the address proves itself the first time we send.
 */
function validEmail(value) {
  return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.length <= 320;
}

/**
 * ⚠️ The same definition the form uses (lib/utils/webUrl). A different rule here
 * would reject working addresses, or pass the form and fail the API.
 */
function validSite(value) {
  const normalized = normalizeWebUrl(typeof value === "string" ? value.trim() : "");
  if (!isWebUrl(normalized)) return null;
  if (isBlockedUrl(normalized)) return null;
  return normalized;
}

/**
 * The per-IP ceiling on starting an analysis, or null when they are under it.
 *
 * ⚠️ Two paths start an analysis: a cookieless visitor falls through to createLead,
 * and a visitor holding an `arrived` row converts that row. Both must call this,
 * or the endpoint goes unmetered.
 *
 * Each limit gets its own message saying when it actually lifts. The wording
 * avoids "rate limited" because the reader is usually someone with several
 * businesses, not an attacker.
 */
async function overLimit(ipHash) {
  const [lastHour, lastDay] = await Promise.all([
    countRecentLeads(ipHash, HOUR_MS),
    countRecentLeads(ipHash, DAY_MS),
  ]);

  if (lastHour >= PER_IP_HOURLY) {
    return NextResponse.json(
      { error: "You've started a few of these in the last hour. Give it an hour and try again." },
      { status: 429 },
    );
  }
  if (lastDay >= PER_IP_DAILY) {
    return NextResponse.json(
      { error: "You've started several of these today. Try again tomorrow." },
      { status: 429 },
    );
  }
  return null;
}

export async function GET(request) {
  const token = readLeadToken(request);
  if (!token) return NextResponse.json({ lead: null });
  return NextResponse.json({ lead: publicLead(await getLead(token)) });
}

export async function POST(request) {
  /**
   * ⚠️ First, before the body is read. A bot that gets a lead row gets an
   * analysis, and the per-IP counters below only cap the damage. The path is
   * registered in `src/instrumentation-client.js`. Removing it there makes every
   * request here fail, including real ones.
   *
   * Local dev always reports isBot: false, so this is inert on localhost.
   */
  if (await isBlockedBot(request, "onboarding/lead")) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const websiteUrl = validSite(body.websiteUrl);

  if (!validEmail(email)) {
    return NextResponse.json({ error: "That email address doesn't look right." }, { status: 400 });
  }
  if (!websiteUrl) {
    return NextResponse.json(
      { error: "Enter the address of your website, like acme.com." },
      { status: 400 },
    );
  }

  /**
   * Asked before anything is created or crawled. Someone who already has an
   * account is sent to log in instead of through an onboarding that ends at a
   * sign-up form that rejects their address.
   *
   * Never fatal: accountExists swallows its own errors and reports "no".
   */
  const account = await accountExists(email);
  if (account.exists) {
    return NextResponse.json({
      accountExists: true,
      provider: account.provider,
      email,
    });
  }

  /**
   * ⚠️ One website, one account. A claimed domain cannot be claimed again, and
   * there is no override from the browser. The second person to type a domain is
   * not reliably its owner, and letting them through hands a stranger a read of
   * someone else's business. A real owner with a dispute uses the contact form.
   *
   * This deliberately overrides the usual "never hard-block" rule, which is about
   * Blot's strategic opinions, not asset ownership. Do not soften it to a warning.
   * Asked before anything is created or crawled, so a blocked attempt costs nothing.
   */
  if ((await websiteHasAccount(websiteUrl)).exists) {
    return NextResponse.json({ websiteHasAccount: true, websiteUrl });
  }

  const ipHash = hashIp(clientIp(request));

  // An existing cookie re-answers step 1 instead of starting over. Someone who
  // hits back and fixes a typo in their URL is the same visitor, and minting a
  // second row would orphan the analysis they already paid us for.
  const existingToken = readLeadToken(request);
  if (existingToken) {
    const existing = await getLead(existingToken);
    if (existing && !existing.claimed_by) {
      /**
       * ⚠️ An `arrived` row has not spent anything yet, so this is a first start
       * and must be rate-limited like one. Every visitor holds a cookie from the
       * moment /start renders, so without this check every first submission would
       * take this branch and skip the per-IP limit.
       *
       * A row that already has a website_url is re-answering and was counted when
       * it first started.
       */
      if (!existing.website_url) {
        const limited = await overLimit(ipHash);
        if (limited) return limited;
      }

      /**
       * A different site means the previous read is about someone else's
       * business, so it goes.
       *
       * ⚠️ The identity's own source_url counts too. /prefetch reads the site while
       * the visitor is still typing their email, so a row can hold an identity
       * while `website_url` is still null. An edited domain must still clear it.
       */
      const siteChanged = Boolean(
        (existing.website_url && existing.website_url !== websiteUrl)
        || (existing.identity?.source_url && existing.identity.source_url !== websiteUrl),
      );
      const updated = await updateLead(existingToken, {
        email,
        website_url: websiteUrl,
        // Leaving an arrived row on `arrived` would report someone who typed
        // their email, watched the whole analysis and left as never having
        // filled the form in — see furthestStage in leadStages.js.
        ...(existing.website_url ? {} : { stage: "identify" }),
        ...(siteChanged ? { identity: null, brand: null, audit: null, stage: "identify" } : {}),
      });
      return NextResponse.json({ lead: publicLead(updated) });
    }
  }

  /**
   * ⚠️ RESUME BEFORE CREATE, so a second device does not start the analysis over.
   * Bounded to email AND website both matching (see findResumableLead). A fresh
   * cookie is issued for the existing row, which makes it their session again.
   *
   * It sits above the rate limit on purpose: resuming existing work is not new spend.
   */
  const resumable = await findResumableLead(email, websiteUrl);
  if (resumable) {
    return setLeadCookie(
      NextResponse.json({ lead: publicLead(resumable), resumed: true }),
      resumable.token,
    );
  }

  const limited = await overLimit(ipHash);
  if (limited) return limited;

  const lead = await createLead({ email, websiteUrl, ipHash });
  if (!lead) {
    return NextResponse.json({ error: "Something went wrong on our end. Try again in a moment." }, { status: 500 });
  }

  return setLeadCookie(NextResponse.json({ lead: publicLead(lead) }), lead.token);
}

export async function PATCH(request) {
  const token = readLeadToken(request);
  if (!token) return NextResponse.json({ error: "No session." }, { status: 400 });

  const body = await request.json().catch(() => ({}));
  const patch = {};

  if (typeof body.stage === "string") patch.stage = body.stage;
  if (body.survey && typeof body.survey === "object") patch.survey = body.survey;
  if (Array.isArray(body.transcript)) patch.transcript = body.transcript;
  if (typeof body.industry === "string") patch.industry = body.industry;

  /**
   * The visitor may correct the brand read before they have an account, and the
   * correction survives into it.
   *
   * ⚠️ Two named sub-objects, not the whole `brand` blob. A client that could post
   * `brand` wholesale could replace the scraped pages, the visual profile, or the
   * industry classification's provenance, and the industry declares Meta's special
   * ad categories. These two hold only what the panel renders as editable fields.
   */
  const editableBrand = ["brandAnalysis", "brandFeedstock"].some(
    (k) => body[k] && typeof body[k] === "object",
  );
  if (editableBrand) {
    const current = await getLead(token);
    if (current?.brand) {
      patch.brand = {
        ...current.brand,
        analysis: { ...current.brand.analysis, ...(body.brandAnalysis || {}) },
        feedstock: { ...current.brand.feedstock, ...(body.brandFeedstock || {}) },
      };
    }
  }

  return NextResponse.json({ lead: publicLead(await updateLead(token, patch)) });
}
