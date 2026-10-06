/**
 * The done-for-you request form's endpoint.
 *
 *   GET  (signed in) — what we already know about them, to pre-fill the form in
 *        Settings > Billing so asking is close to one click.
 *   POST (public)    — save the request and email team@blot.dev.
 *
 * ⚠️ The email is sent even when the database write fails (flagged NOT SAVED),
 * same design as /api/giveaway/apply: a lost lead costs more than a duplicate.
 * The browser only sees an error when BOTH failed.
 *
 * ⚠️ `/api/done-for-you` POST is declared in src/instrumentation-client.js, which
 * BotID needs before checkBotId can pass a real browser. botIdCoverage.test.js
 * asserts the pair. Never remove one without the other.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isBlockedBot } from "@/lib/security/botGate";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { normalizeWebUrl } from "@/lib/utils/webUrl";
import { clientIp, hashIp } from "@/lib/onboarding/leadToken";
import { firstProblem, surveyLabel } from "@/lib/doneForYou/requestFields";
import { createRequest, askedRecently, countRecentFromIp } from "@/lib/doneForYou/requestStore";
import { ACQUISITION_SOURCES, ADS_MANAGED_BY, MONTHLY_AD_BUDGETS } from "@/lib/onboarding/surveyOptions";
import { sendDoneForYouRequestEmail } from "@/services/email";

const HOUR_MS = 60 * 60 * 1000;
const PER_IP_HOURLY = 3;
const PER_IP_DAILY = 8;

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function GET() {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ data: profile }, { data: business }] = await Promise.all([
    supabase
      .from("user_profiles")
      .select("full_name, email, acquisition_source, acquisition_source_other, ads_managed_by, onboarding_state")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("business_profiles")
      .select("business_name, source_url")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return NextResponse.json({
    name: profile?.full_name || user.user_metadata?.full_name || "",
    email: profile?.email || user.email || "",
    businessName: business?.business_name || "",
    websiteUrl: business?.source_url || "",
    acquisitionSource: profile?.acquisition_source || "",
    acquisitionSourceOther: profile?.acquisition_source_other || "",
    adsManagedBy: profile?.ads_managed_by || "",
    monthlyAdBudget: profile?.onboarding_state?.survey?.monthlyAdBudget || "",
  });
}

export async function POST(request) {
  try {
    if (await isBlockedBot(request, "done-for-you")) {
      return NextResponse.json({ error: "Access denied." }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const values = {
      name: str(body.name, 80),
      email: str(body.email, 320),
      businessName: str(body.businessName, 120),
      websiteUrl: normalizeWebUrl(str(body.websiteUrl, 500)),
      acquisitionSource: str(body.acquisitionSource, 40),
      acquisitionSourceOther: body.acquisitionSource === "other" ? str(body.acquisitionSourceOther, 200) : "",
      adsManagedBy: str(body.adsManagedBy, 40),
      monthlyAdBudget: str(body.monthlyAdBudget, 40),
    };

    const problem = firstProblem(values) || (isBlockedUrl(values.websiteUrl) ? "Enter your website, like acme.com." : null);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });

    // Signed in? Then it came from the app and we can tie it to the account.
    // Anyone else is the public pricing page, whatever the body claims.
    const { user } = await getAuthUser();
    const origin = user && body.origin === "billing" ? "billing" : "landing";

    const ipHash = hashIp(clientIp(request));
    const [lastHour, lastDay] = await Promise.all([
      countRecentFromIp(ipHash, HOUR_MS),
      countRecentFromIp(ipHash, 24 * HOUR_MS),
    ]);
    if (lastHour >= PER_IP_HOURLY) {
      return NextResponse.json({ error: "You've sent a few of these in the last hour. Try again in an hour." }, { status: 429 });
    }
    if (lastDay >= PER_IP_DAILY) {
      return NextResponse.json({ error: "You've sent several of these today. Try again tomorrow." }, { status: 429 });
    }

    // Already asked today: same thank-you, no second row, no second email.
    if (await askedRecently(values.email)) return NextResponse.json({ ok: true, duplicate: true });

    const saved = await createRequest({ ...values, userId: user?.id || null, origin, ipHash });
    const heard = surveyLabel(ACQUISITION_SOURCES, values.acquisitionSource);
    const mailed = await sendDoneForYouRequestEmail({
      name: values.name,
      email: values.email,
      businessName: values.businessName,
      websiteUrl: values.websiteUrl,
      heardFrom: values.acquisitionSourceOther ? `${heard}: ${values.acquisitionSourceOther}` : heard,
      adsManagedBy: surveyLabel(ADS_MANAGED_BY, values.adsManagedBy),
      monthlyAdBudget: surveyLabel(MONTHLY_AD_BUDGETS, values.monthlyAdBudget),
      origin,
      saved: saved.ok,
    });

    if (!saved.ok && !mailed.success) {
      console.error("[doneForYou] request lost", { db: saved.message, mail: mailed.error });
      return NextResponse.json({ error: "Something went wrong on our end. Try again in a moment." }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[doneForYou] unexpected error:", err);
    return NextResponse.json({ error: "Something went wrong on our end. Try again in a moment." }, { status: 500 });
  }
}
