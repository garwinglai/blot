/**
 * The giveaway application form's one endpoint. Public, by definition: the
 * person filling it in does not have an account and is not being asked to make
 * one.
 *
 * ⚠️ The email is sent even when the database write fails, and that is the whole
 * design. This form will carry paid traffic to collect a small number of
 * genuinely valuable applications, and the cost of losing one is far higher than
 * the cost of a duplicate in an inbox. So the row is best effort and the email is
 * the receipt: if the migration was never applied, or the secret key is wrong, or
 * Postgres is down, the applicant still lands in team@blot.dev flagged NOT SAVED.
 * The only failure that returns an error to the browser is one where BOTH failed.
 *
 * ⚠️ `/api/giveaway/apply` is declared in src/instrumentation-client.js. It calls
 * checkBotId() below, and a route that checks without being declared rejects
 * every request in production, real people included — and cannot be caught
 * locally, because local dev always answers isBot: false. The pair is asserted by
 * src/app/api/__tests__/botIdCoverage.test.js. Never remove one without the other.
 */

import { NextResponse } from "next/server";
import { isBlockedBot } from "@/lib/security/botGate";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { clientIp, hashIp } from "@/lib/onboarding/leadToken";
import { createApplication, countRecentApplications } from "@/lib/giveaway/applicationStore";
import { validName, validEmail, validPhone, ATTRIBUTION_KEYS } from "@/lib/giveaway/applicationFields";
import { sendGiveawayApplicationEmail } from "@/services";
import { ARR_VALUES, arrLabel } from "@/content/apply";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const PER_IP_HOURLY = 3;
const PER_IP_DAILY = 8;

/**
 * ⚠️ The same definition the form uses, imported from lib/utils/webUrl for
 * exactly that reason. A second, subtly different rule here is how someone gets
 * told their working address is invalid, or worse passes the form and fails here.
 *
 * The SSRF check is the one thing the form does not do, and it is server-only by
 * nature: the browser has no stake in whether this URL points at our own metadata
 * endpoint, and a client-side copy would only teach an attacker the rule.
 */
function validSite(value) {
  const normalized = normalizeWebUrl(typeof value === "string" ? value.trim() : "");
  if (!isWebUrl(normalized)) return null;
  if (isBlockedUrl(normalized)) return null;
  return normalized;
}

/**
 * Attribution, re-clamped rather than trusted. The form applies exactly this
 * allowlist on the way out (readAttribution in applicationFields), and this
 * applies it again on the way in, because the value lands in a JSONB column and
 * a public form that can write arbitrary JSON into our database is a public form
 * that can fill the disk.
 */
function cleanSource(raw) {
  if (!raw || typeof raw !== "object") return {};
  const out = {};
  for (const key of ATTRIBUTION_KEYS) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 200);
  }
  return out;
}

export async function POST(request) {
  try {
    /**
     * ⚠️ First, before the body is even read. This form is going to be promoted
     * hard, and a public form behind a giveaway is the most scraped shape on the
     * internet. The per-IP counters below are a ceiling on damage, not a defence:
     * a botnet has as many addresses as it likes. This is the actual gate.
     *
     * Local dev always reports isBot: false, so this is inert on localhost.
     */
    if (await isBlockedBot(request, "giveaway/apply")) {
      return NextResponse.json({ error: "Access denied." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));

    const firstName = typeof body.firstName === "string" ? body.firstName.trim() : "";
    const lastName = typeof body.lastName === "string" ? body.lastName.trim() : "";
    const email = typeof body.email === "string" ? body.email.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    const websiteUrl = validSite(body.websiteUrl);
    const currentArr = typeof body.currentArr === "string" ? body.currentArr : "";

    /**
     * ⚠️ Every message below names the field, because this form is longer than
     * the rest of the site's and a generic "check your details" makes someone
     * re-read six inputs to find the one we did not like. The form validates the
     * same rules before it posts, so anyone reaching these has either turned off
     * JavaScript or is not a browser.
     */
    if (!validName(firstName)) {
      return NextResponse.json({ error: "Enter your first name." }, { status: 400 });
    }
    if (!validName(lastName)) {
      return NextResponse.json({ error: "Enter your last name." }, { status: 400 });
    }
    if (!validEmail(email)) {
      return NextResponse.json({ error: "That email address doesn't look right." }, { status: 400 });
    }
    if (!validPhone(phone)) {
      return NextResponse.json({ error: "Enter a phone number we can reach you on." }, { status: 400 });
    }
    if (!websiteUrl) {
      return NextResponse.json(
        { error: "Enter the address of your website, like acme.com." },
        { status: 400 },
      );
    }
    if (!ARR_VALUES.includes(currentArr)) {
      return NextResponse.json({ error: "Pick your revenue range." }, { status: 400 });
    }

    /**
     * ⚠️ The three confirmations are checked here and constrained in the database,
     * which is belt and braces on purpose. They are the eligibility gates and the
     * case-study consent, which is half of what we are actually paid in for this
     * offer. An application that did not tick all three is not an application we
     * want a record of, so it is refused here rather than stored with a false.
     */
    if (!body.isUsBased || !body.isProductBusiness || !body.consentsCaseStudy) {
      return NextResponse.json(
        { error: "Tick all three boxes to apply. They are the terms of the offer." },
        { status: 400 },
      );
    }

    const ipHash = hashIp(clientIp(request));
    const [lastHour, lastDay] = await Promise.all([
      countRecentApplications(ipHash, HOUR_MS),
      countRecentApplications(ipHash, DAY_MS),
    ]);

    // Two limits, two sentences. One message for both was a lie half the time:
    // it told someone who hit the DAILY cap to come back in an hour, so they did,
    // and read the same sentence again. Same reasoning as /api/onboarding/lead.
    if (lastHour >= PER_IP_HOURLY) {
      return NextResponse.json(
        { error: "You've sent a few of these in the last hour. Give it an hour and try again." },
        { status: 429 },
      );
    }
    if (lastDay >= PER_IP_DAILY) {
      return NextResponse.json(
        { error: "You've sent several of these today. Try again tomorrow." },
        { status: 429 },
      );
    }

    const source = cleanSource(body.source);
    const saved = await createApplication({
      firstName, lastName, email, phone, websiteUrl, currentArr, ipHash, source,
    });

    /**
     * ⚠️ A duplicate is a success, not an error, and it returns before the email.
     * Someone who applied last week and forgot, or who double-clicked, should see
     * the same thank-you page rather than being told off. Nothing is written and
     * nothing is mailed, so a refresh loop cannot flood the inbox — which is the
     * other half of why the unique index is in the database rather than in a
     * read-then-write here.
     */
    if (!saved.ok && saved.reason === "duplicate") {
      return NextResponse.json({ ok: true, duplicate: true }, { status: 200 });
    }

    // Best effort, and never awaited into a failure. See the header: the email is
    // the receipt, so it goes out whether or not the row landed.
    const mailed = await sendGiveawayApplicationEmail({
      firstName,
      lastName,
      email,
      phone,
      websiteUrl,
      arr: arrLabel(currentArr),
      saved: saved.ok,
      source,
    });

    /**
     * The only genuine failure: no row AND no email, which means the application
     * exists nowhere. Anything else is a success from where the applicant sits,
     * because at least one durable copy of them reached us.
     */
    if (!saved.ok && !mailed.success) {
      console.error("[giveaway] application lost", { db: saved.message, mail: mailed.error });
      return NextResponse.json(
        { error: "Something went wrong on our end. Try again in a moment." },
        { status: 500 },
      );
    }

    if (!saved.ok) {
      console.error("[giveaway] db write failed, email delivered instead:", saved.message);
    }

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("[giveaway] unexpected error:", error);
    return NextResponse.json({ error: "An unexpected error occurred." }, { status: 500 });
  }
}
