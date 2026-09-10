/**
 * The visitor's own lead row. Public: there is no account yet, by design.
 *
 *   POST   create (or re-answer step 1 on an existing cookie)
 *   GET    read
 *   PATCH  update the parts a browser owns — survey answers, brand corrections,
 *          the stage, the transcript
 *
 * ⚠️ THE COOKIE IS THE AUTHORIZATION, WITH ONE BOUNDED EXCEPTION. GET and PATCH
 * resolve a token from an httpOnly cookie and hand it to leadStore, which looks
 * up by token and nothing else — no id in a body, no way to name a row you do
 * not already hold. POST additionally resumes an abandoned session when the
 * email AND the website both match, which is how someone picks up on a second
 * device. Read the warning on findResumableLead before widening that to either
 * field on its own.
 *
 * ⚠️ THE RATE LIMIT LIVES ON CREATE, NOT ON ANALYSE, BECAUSE CREATE COMES FIRST.
 * One lead is one analysis, and refusing the row costs a visitor a sentence
 * while refusing the analysis costs us a crawl we already paid for. /analyze
 * re-checks anyway — two cheap checks around one expensive thing.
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
 * ⚠️ THE SAME DEFINITION THE FORM USES. isWebUrl/normalizeWebUrl are in
 * lib/utils/webUrl precisely so the browser can validate against them before
 * posting. A second, subtly different rule here is how someone gets told their
 * working address is invalid — or worse, passes the form and fails the API.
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
 * ⚠️ A FUNCTION BECAUSE THERE ARE NOW TWO WAYS TO START ONE. A visitor without a
 * cookie falls through to createLead at the bottom; a visitor holding an
 * `arrived` row converts that row instead, higher up. Both are the first crawl
 * this person has asked us to pay for, so both pass through here — and inlining
 * it in only one of them is how the endpoint quietly becomes unmetered.
 *
 * ⚠️ THE TWO LIMITS GET TWO DIFFERENT SENTENCES, because one message for both
 * was a lie half the time. It said "give it an hour" to someone who had hit the
 * DAILY cap, so they came back in an hour and read the same sentence again. Say
 * which wall was hit and when it actually lifts.
 *
 * Deliberately not "rate limited". The person reading this is far more likely to
 * be someone with three businesses than an attacker, and the attacker learns
 * nothing from the wording either way.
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
   * ⚠️ FIRST, BEFORE THE BODY IS EVEN READ. This is the gate in front of the
   * crawl, so a bot that gets a lead row gets an analysis, and the per-IP
   * counters below are a ceiling on damage rather than a defence — a botnet has
   * as many IPs as it likes. The path is registered in
   * `src/instrumentation-client.js`; removing it there makes every request here
   * fail, including real ones.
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
   * ⚠️ ASKED BEFORE ANYTHING IS CREATED OR CRAWLED. Someone who already has an
   * account and types their address here is not a new visitor — walking them
   * through an onboarding they finished months ago, and ending it at a sign-up
   * form that will reject the address, is the worst version of this flow. They
   * get sent to log in instead.
   *
   * Never fatal: accountExists swallows its own errors and reports "no", so a
   * lookup failure costs a returning user one extra form rather than blocking a
   * new one from starting.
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
   * ⚠️ ONE WEBSITE, ONE ACCOUNT. A claimed domain cannot be claimed again, and
   * unlike every other guard in this flow there is NO WAY PAST IT from the
   * browser — no override flag, no second button. Owner's call, 2026-08-31.
   *
   * The reasoning is that the second person to type a domain is not reliably its
   * owner. Letting them through hands a stranger a brand read, a landing-page
   * audit and a competitor sweep for a business they may have nothing to do
   * with, and quietly splits one business across two accounts nobody can
   * reconcile later. The person who IS the owner and finds their site already
   * taken has a genuine dispute, and a dispute belongs with a human — hence the
   * contact form rather than a "keep going" button.
   *
   * ⚠️ THIS DELIBERATELY OVERRIDES THE USUAL "NEVER HARD-BLOCK" RULE, which is
   * about Blot's strategic opinions (budgets, scaling, targeting) and not about
   * who owns an asset. Do not "fix" this back to a soft warning.
   *
   * ⚠️ ASKED BEFORE ANYTHING IS CREATED OR CRAWLED, like the email check above,
   * so a blocked attempt costs us nothing at all.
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
       * ⚠️ AN `arrived` ROW HAS NOT SPENT ANYTHING YET, SO THIS IS A FIRST START
       * AND HAS TO BE METERED LIKE ONE. Every visitor now holds a cookie from
       * the moment /start renders, so without this check the branch below — which
       * exists to let someone fix a typo for free — would be the path EVERY
       * first-time submission takes, and the per-IP limit would never be
       * consulted again by anybody. That is the whole gate in front of the crawl.
       *
       * A row that already has a website_url is the case this branch was written
       * for: they are re-answering, they were counted when they first started,
       * and charging them a second time for correcting a typo is the bug.
       */
      if (!existing.website_url) {
        const limited = await overLimit(ipHash);
        if (limited) return limited;
      }

      /**
       * A different site means the previous read is about someone else's
       * business, so it goes — leaving it would show them a brand kit for a
       * domain they just corrected away from.
       *
       * ⚠️ THE IDENTITY'S OWN ADDRESS COUNTS TOO, NOT JUST THE ROW'S. /prefetch
       * reads the site while the visitor is still typing their email, so a row
       * can now hold an identity while `website_url` is still null — and if they
       * then edit the domain before submitting, the old test saw no change and
       * kept a read about the address they just corrected away from. The
       * confirmation card would have shown the wrong business, with the right one
       * still loading behind it. Asking whether the READ is about the address in
       * front of us is the question that was always meant.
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
   * Bounded to email AND website both matching — see findResumableLead, which
   * carries the reasoning. A fresh cookie is issued for the existing row, which
   * is what makes it their session again.
   *
   * It also sits above the rate limit on purpose: picking up work you already
   * paid for is not new spend, and refusing it would punish exactly the person
   * this flow is trying not to make repeat themselves.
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
   * ⚠️ THE VISITOR MAY CORRECT THE BRAND READ BEFORE THEY HAVE AN ACCOUNT, and
   * the correction has to survive into it — that is half the point of letting
   * them edit at all. Someone who watches Blot call their business the wrong
   * thing and cannot fix it has learned something worse about the product than
   * if it had never guessed.
   *
   * ⚠️ TWO NAMED SUB-OBJECTS, NOT THE WHOLE `brand` BLOB. A client that could
   * post `brand` wholesale could replace the scraped pages, the visual profile,
   * or the industry classification's provenance with anything at all — and the
   * industry is what declares Meta's special ad categories. These two hold what
   * the panel actually renders as editable fields, and nothing else.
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
