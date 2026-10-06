import { Resend } from "resend";
import { REFERRAL_FRIEND_REWARD } from "@/lib/billing/creditConfig";

let _resend = null;
export function getResendClient() {
  if (!process.env.RESEND_API_KEY) return null;
  if (!_resend) _resend = new Resend(process.env.RESEND_API_KEY);
  return _resend;
}

/**
 * The origin every link and image inside an email points at.
 *
 * ⚠️ A LOCALHOST ORIGIN IS REFUSED, DELIBERATELY. `NEXT_PUBLIC_APP_URL` is
 * `https://localhost:3000` on a dev machine, which is right for OAuth redirects
 * and Stripe returns — the browser sending those requests is the same browser
 * that gets redirected back. Mail is the opposite: the link is opened later, by
 * a person, in an inbox, usually on a phone. A localhost link there is dead on
 * arrival, and the reader has no way to tell it was a dev artifact rather than
 * us being broken. Free-tool verify links are the worst case, since the click IS
 * the analysis — they never get their report.
 *
 * Every caller of this lives in `services/email/`, so refusing localhost cannot
 * affect anything but a mailed link. To exercise a mailed link against local
 * code, swap the origin in the URL bar — the path is identical, and free-tool
 * tokens live in the same Supabase project either way.
 */
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:|\/|$)/i;

export const getAppUrl = () => {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured && !LOCAL_ORIGIN.test(configured.trim())) {
    return configured.trim().replace(/\/+$/, "");
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "https://blot.dev";
};

/** Escape text that gets interpolated into an email's HTML body. Business names
 *  are user-supplied, so an unescaped one is markup injection into the email. */
export const escapeHtml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Build a From header that shows WHO the invite is from while still sending on
 * our own verified domain: `Acme Coffee (via Blot) <invites@blot.dev>`.
 *
 * We cannot send AS the user. Resend only signs mail for domains verified in our
 * account, and putting a gmail.com address in From would fail that domain's
 * DMARC policy and land the invite in spam (or be rejected outright). The
 * display name plus a replyTo pointing at their real address is the pattern that
 * actually delivers — a reply goes straight to the referrer, not to us.
 *
 * The display name is STRIPPED of quotes, commas, angle brackets and newlines
 * before being quoted: a raw newline in a header is header injection, and a
 * stray quote or comma silently breaks the address into two malformed ones.
 */
export function referralFromHeader(fromName) {
  const configured = process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>";
  if (!fromName) return configured;
  const address = configured.match(/<([^>]+)>/)?.[1] || configured;
  const safeName = String(fromName).replace(/[<>",\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!safeName) return configured;
  return `"${safeName} (via Blot)" <${address}>`;
}

/**
 * Send a referral invite — an email with the sender's referral link, framed as a
 * gift from them. `fromName` is the sender's business name where we have one;
 * `fromEmail` becomes the replyTo so the recipient can answer them directly.
 * @param {{ to: string, link: string, fromName?: string, fromEmail?: string, friendReward?: number }} args
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendReferralInviteEmail({
  to,
  link,
  fromName,
  fromEmail,
  friendReward = REFERRAL_FRIEND_REWARD,
}) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping referral email");
      return { success: false, error: "Email service not configured" };
    }
    const appUrl = getAppUrl();
    // Two forms of the same name: one stripped of newlines for the subject
    // header, one HTML-escaped for the body. Neither is the raw input.
    const plainName = String(fromName || "A friend").replace(/[\r\n]+/g, " ").trim() || "A friend";
    const sender = escapeHtml(plainName);
    const inviter = `${sender} uses Blot`;
    const credits = friendReward.toLocaleString();
    const { error } = await resend.emails.send({
      from: referralFromHeader(fromName),
      to: [to],
      ...(fromEmail ? { replyTo: fromEmail } : {}),
      subject: `${plainName} uses Blot and thinks you'd like it too`,
      html: `
        <!DOCTYPE html>
        <html>
          <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
          <body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background-color:#ffffff;">
            <table role="presentation" style="width:100%;border-collapse:collapse;">
              <tr><td style="padding:40px 20px;">
                <table role="presentation" style="max-width:600px;margin:0 auto;width:100%;">
                  <tr><td>
                    <h1 style="font-size:24px;font-weight:600;color:#1a1a1a;margin:0 0 16px 0;line-height:1.3;">
                      ${inviter} and thinks you'd like it too
                    </h1>
                    <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 20px 0;">
                      Blot is an AI creative strategist and media buyer that runs your ads end to end. It builds the
                      strategy, writes the copy, makes the creative, and reads the results.
                    </p>
                    <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 28px 0;">
                      ${sender} left you a gift: <strong style="color:#1a1a1a;">${credits} free credits</strong>,
                      yours when you subscribe to a plan. Signing up is free, so you can try Blot first.
                    </p>
                    <a href="${link}" style="display:inline-block;background-color:#7c5cff;color:#ffffff;text-decoration:none;font-size:16px;font-weight:500;padding:12px 24px;border-radius:10px;">
                      Claim your ${credits} credits
                    </a>
                    <p style="font-size:13px;line-height:1.6;color:#8a8a8a;margin:28px 0 0 0;">
                      Or open this link: <a href="${link}" style="color:#7c5cff;">${link}</a>
                    </p>
                    <p style="font-size:13px;line-height:1.6;color:#8a8a8a;margin:24px 0 0 0;">
                      <a href="${appUrl}" style="color:#8a8a8a;">Blot</a>
                    </p>
                  </td></tr>
                </table>
              </td></tr>
            </table>
          </body>
        </html>
      `,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Send a question from the landing page contact form to the Blot team.
 * @param {{ email: string, message: string }} args
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendContactQuestionEmail({ email, message }) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping contact email");
      return { success: false, error: "Email service not configured" };
    }

    const to = process.env.CONTACT_NOTIFY_EMAIL || "team@blot.dev";
    const safeMessage = String(message)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\n/g, "<br />");

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      replyTo: email,
      subject: `New question from ${email}`,
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
          </head>
          <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #ffffff;">
            <table role="presentation" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 40px 20px;">
                  <table role="presentation" style="max-width: 600px; margin: 0 auto; width: 100%;">
                    <tr>
                      <td>
                        <h1 style="font-size: 22px; font-weight: 600; color: #1a1a1a; margin: 0 0 16px 0;">New question from the landing page</h1>
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0 0 8px 0;">
                          From: <strong style="color: #1a1a1a;">${email}</strong>
                        </p>
                        <div style="background-color: #f8f8f8; border-radius: 8px; padding: 20px; margin: 16px 0 0 0;">
                          <p style="font-size: 16px; line-height: 1.6; color: #1a1a1a; margin: 0;">${safeMessage}</p>
                        </div>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </body>
        </html>
      `,
      text: `New question from the landing page\n\nFrom: ${email}\n\n${message}`,
    });

    if (error) {
      console.error("Resend contact email error:", error);
      return { success: false, error: error.message };
    }

    return { success: true, data };
  } catch (error) {
    console.error("Error sending contact question email:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Refund request from a user via the cancel modal. Sends to the founder/support
 * inbox with the user's email as reply-to (so a reply goes straight to them) and
 * the server-computed usage + policy verdict so the refund decision is grounded
 * in real data, not the user's claim. Does NOT issue a refund — that stays manual.
 */
export async function sendRefundRequestEmail({ email, plan, creditsUsed, creditsCap, daysOnPlan, dayWindow, eligible, verdict, userReason, lastCharge }) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping refund request email");
      return { success: false, error: "Email service not configured" };
    }

    const to = process.env.REFUND_NOTIFY_EMAIL || process.env.CONTACT_NOTIFY_EMAIL || "team@blot.dev";
    const badge = eligible ? "✅ Within policy" : "⚠️ Out of policy";
    const days = daysOnPlan === null ? "unknown" : `${daysOnPlan}`;
    const chargeLine = lastCharge
      ? `$${Number(lastCharge.amountUsd).toFixed(2)} on ${new Date(lastCharge.date).toLocaleDateString()} · ${lastCharge.id}`
      : "no subscription payment on record";
    const safeReason = userReason
      ? String(userReason).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br />")
      : "";

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      replyTo: email,
      subject: `Refund request from ${email}${eligible ? "" : " (out of policy)"}`,
      html: `
        <!DOCTYPE html>
        <html>
          <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
          <body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#fff;">
            <table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
              <table role="presentation" style="max-width:600px;margin:0 auto;width:100%;"><tr><td>
                <h1 style="font-size:22px;font-weight:600;color:#1a1a1a;margin:0 0 16px;">Refund request</h1>
                <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 16px;">
                  From: <strong style="color:#1a1a1a;">${email}</strong> · Plan: ${plan || "—"}
                </p>
                <div style="background:#f8f8f8;border-radius:8px;padding:20px;margin:0 0 16px;font-size:15px;line-height:1.8;color:#1a1a1a;">
                  <div><strong>${badge}</strong> — ${verdict}</div>
                  <div>Credits used this period: <strong>${creditsUsed}</strong> (cap ${creditsCap})</div>
                  <div>Days on plan: <strong>${days}</strong> (window ${dayWindow})</div>
                  <div>Charge to refund: <strong>${chargeLine}</strong></div>
                </div>
                ${safeReason ? `<div style="background:#f8f8f8;border-radius:8px;padding:20px;margin:0 0 16px;"><div style="font-size:13px;color:#6a6a6a;margin:0 0 6px;">Why they're leaving</div><div style="font-size:15px;line-height:1.6;color:#1a1a1a;">${safeReason}</div></div>` : ""}
                <p style="font-size:14px;line-height:1.6;color:#6a6a6a;margin:0;">
                  Their subscription is already set to cancel at period end. Reply here to reach
                  ${email}. To refund, issue it in Stripe — the webhook claws back the credits.
                </p>
              </td></tr></table>
            </td></tr></table>
          </body>
        </html>
      `,
      text: `Refund request from ${email} (plan: ${plan || "—"})\n\n${badge} — ${verdict}\nCredits used this period: ${creditsUsed} (cap ${creditsCap})\nDays on plan: ${days} (window ${dayWindow})\nCharge to refund: ${chargeLine}\n${userReason ? `\nWhy they're leaving: ${userReason}\n` : ""}\nSubscription already set to cancel at period end. Reply to reach the user. Refund in Stripe; the webhook claws back credits.`,
    });

    if (error) {
      console.error("Resend refund request email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending refund request email:", error);
    return { success: false, error: error.message };
  }
}

/** To the user: their paid subscription is set to cancel. */
export async function sendSubscriptionCanceledEmail({ email, periodEnd }) {
  try {
    const resend = getResendClient();
    if (!resend || !email) {
      if (!resend) console.warn("RESEND_API_KEY not configured, skipping subscription-canceled email");
      return { success: false, error: "Email service not configured" };
    }
    const endsOn = periodEnd
      ? new Date(periodEnd).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
      : null;
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [email],
      subject: "Your Blot subscription is canceling",
      html: `
        <!DOCTYPE html><html><head><meta charset="utf-8"></head>
        <body style="margin:0;padding:40px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#fff;color:#1a1a1a;">
          <div style="max-width:560px;margin:0 auto;">
            <h1 style="font-size:22px;font-weight:600;margin:0 0 16px;">Your subscription is canceling</h1>
            <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 12px;">
              Your Blot subscription is set to end ${endsOn ? `on <strong style="color:#1a1a1a;">${endsOn}</strong>` : "at the end of your current billing period"}.
              You'll keep your plan and remaining plan credits until then, then move to the free plan.
            </p>
            <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0;">
              Your purchased credits always stay. Changed your mind? You can resubscribe anytime from Settings.
            </p>
          </div>
        </body></html>`,
      text: `Your Blot subscription is set to end ${endsOn ? `on ${endsOn}` : "at the end of your current billing period"}. You'll keep your plan and remaining plan credits until then, then move to the free plan. Purchased credits always stay. You can resubscribe anytime from Settings.`,
    });
    if (error) {
      console.error("Resend subscription-canceled email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending subscription-canceled email:", error);
    return { success: false, error: error.message };
  }
}

/** To the user: their refund has been processed and their paid plan has ended. */
export async function sendRefundClearedEmail({ email }) {
  try {
    const resend = getResendClient();
    if (!resend || !email) {
      if (!resend) console.warn("RESEND_API_KEY not configured, skipping refund-cleared email");
      return { success: false, error: "Email service not configured" };
    }
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [email],
      subject: "Your Blot refund has been processed",
      html: `
        <!DOCTYPE html><html><head><meta charset="utf-8"></head>
        <body style="margin:0;padding:40px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#fff;color:#1a1a1a;">
          <div style="max-width:560px;margin:0 auto;">
            <h1 style="font-size:22px;font-weight:600;margin:0 0 16px;">Your refund is on its way</h1>
            <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 12px;">
              We've processed your refund. It should appear on your statement within a few business days,
              depending on your bank.
            </p>
            <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0;">
              Your paid plan has ended and you're now on the free plan. Your purchased credits are still
              available. Thanks for giving Blot a try.
            </p>
          </div>
        </body></html>`,
      text: `We've processed your refund. It should appear on your statement within a few business days. Your paid plan has ended and you're now on the free plan. Your purchased credits are still available. Thanks for giving Blot a try.`,
    });
    if (error) {
      console.error("Resend refund-cleared email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending refund-cleared email:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Page the Blot team about a cron/monitor problem — the email form of an ops
 * alert. Goes to team@blot.dev (override via OPS_NOTIFY_EMAIL). Used by
 * alertOps() when a sweep fails, a run is degraded, or the sync pipeline stalls.
 * Best-effort: no RESEND key just no-ops so local/dev never breaks.
 *
 * @param {{ message: string, context?: Object|null, source?: string }} args
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendOpsAlertEmail({ message, context = null, source = "monitor" }) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping ops alert email");
      return { success: false, error: "Email service not configured" };
    }

    const to = process.env.OPS_NOTIFY_EMAIL || process.env.CONTACT_NOTIFY_EMAIL || "team@blot.dev";
    const appUrl = getAppUrl();
    const contextJson = context
      ? JSON.stringify(context, null, 2).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      : null;

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      subject: `[Blot ${source}] ${message}`.slice(0, 120),
      html: `
        <!DOCTYPE html>
        <html>
          <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
          <body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#fff;">
            <table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
              <table role="presentation" style="max-width:600px;margin:0 auto;width:100%;"><tr><td>
                <p style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:#b45309;margin:0 0 8px;">Ops alert · ${source}</p>
                <h1 style="font-size:20px;font-weight:600;color:#1a1a1a;margin:0 0 16px;line-height:1.4;">${message.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}</h1>
                ${contextJson ? `<pre style="background:#f8f8f8;border-radius:8px;padding:16px;font-size:12px;line-height:1.5;color:#1a1a1a;overflow-x:auto;white-space:pre-wrap;">${contextJson}</pre>` : ""}
                <p style="font-size:14px;line-height:1.6;color:#6a6a6a;margin:20px 0 0;">
                  Check system health at <a href="${appUrl}/admin/health" style="color:#7c5cff;">${appUrl}/admin/health</a>.
                </p>
              </td></tr></table>
            </td></tr></table>
          </body>
        </html>
      `,
      text: `Ops alert (${source})\n\n${message}\n\n${context ? JSON.stringify(context, null, 2) + "\n\n" : ""}System health: ${appUrl}/admin/health`,
    });

    if (error) {
      console.error("Resend ops alert email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending ops alert email:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Notify the Blot team when a user submits feedback (a bug report, a note, or a
 * feature request) from the in-app widget. Goes to team@blot.dev (override via FEEDBACK_NOTIFY_EMAIL).
 * Reply-to is the submitting user so a reply reaches them directly. Best-effort:
 * no RESEND key just no-ops so the feedback DB write is never blocked.
 *
 * @param {{ type: 'bug'|'note'|'feature', message: string, stepsToReproduce?: string|null,
 *   userEmail?: string|null, pageUrl?: string|null, userAgent?: string|null,
 *   viewport?: string|null, consoleLogs?: Array<any>|null }} args
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendFeedbackNotificationEmail({
  type,
  message,
  stepsToReproduce = null,
  userEmail = null,
  pageUrl = null,
  userAgent = null,
  viewport = null,
  consoleLogs = null,
}) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping feedback notification email");
      return { success: false, error: "Email service not configured" };
    }

    const to = process.env.FEEDBACK_NOTIFY_EMAIL || process.env.CONTACT_NOTIFY_EMAIL || "team@blot.dev";
    const isBug = type === "bug";
    const label = isBug ? "Bug report" : type === "feature" ? "Feature request" : "Note";
    const esc = (s) =>
      String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const safeMessage = esc(message).replace(/\n/g, "<br />");
    const safeSteps = stepsToReproduce ? esc(stepsToReproduce).replace(/\n/g, "<br />") : "";
    const logsText =
      Array.isArray(consoleLogs) && consoleLogs.length
        ? consoleLogs
            .slice(0, 20)
            .map((l) => (typeof l === "string" ? l : JSON.stringify(l)))
            .join("\n")
        : "";
    const safeLogs = logsText ? esc(logsText) : "";

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      ...(userEmail ? { replyTo: userEmail } : {}),
      subject: `[Blot ${label}] ${String(message).slice(0, 80)}`,
      html: `
        <!DOCTYPE html>
        <html>
          <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
          <body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#fff;">
            <table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
              <table role="presentation" style="max-width:600px;margin:0 auto;width:100%;"><tr><td>
                <p style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:${isBug ? "#b45309" : "#7c5cff"};margin:0 0 8px;">New ${label.toLowerCase()}</p>
                <h1 style="font-size:20px;font-weight:600;color:#1a1a1a;margin:0 0 16px;line-height:1.4;">${label}</h1>
                <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 16px;">
                  From: <strong style="color:#1a1a1a;">${userEmail ? esc(userEmail) : "unknown user"}</strong>
                </p>
                <div style="background:#f8f8f8;border-radius:8px;padding:20px;margin:0 0 16px;">
                  <p style="font-size:16px;line-height:1.6;color:#1a1a1a;margin:0;">${safeMessage}</p>
                </div>
                ${safeSteps ? `<div style="background:#f8f8f8;border-radius:8px;padding:20px;margin:0 0 16px;"><div style="font-size:13px;color:#6a6a6a;margin:0 0 6px;">Steps to reproduce</div><div style="font-size:15px;line-height:1.6;color:#1a1a1a;">${safeSteps}</div></div>` : ""}
                <div style="font-size:13px;line-height:1.8;color:#6a6a6a;margin:0 0 16px;">
                  ${pageUrl ? `<div>Page: <strong style="color:#1a1a1a;">${esc(pageUrl)}</strong></div>` : ""}
                  ${viewport ? `<div>Viewport: ${esc(viewport)}</div>` : ""}
                  ${userAgent ? `<div>Browser: ${esc(userAgent)}</div>` : ""}
                </div>
                ${safeLogs ? `<div style="font-size:13px;color:#6a6a6a;margin:0 0 6px;">Recent console logs</div><pre style="background:#f8f8f8;border-radius:8px;padding:16px;font-size:12px;line-height:1.5;color:#1a1a1a;overflow-x:auto;white-space:pre-wrap;">${safeLogs}</pre>` : ""}
              </td></tr></table>
            </td></tr></table>
          </body>
        </html>
      `,
      text: `New ${label.toLowerCase()}\n\nFrom: ${userEmail || "unknown user"}\n\n${message}\n${stepsToReproduce ? `\nSteps to reproduce:\n${stepsToReproduce}\n` : ""}${pageUrl ? `\nPage: ${pageUrl}` : ""}${viewport ? `\nViewport: ${viewport}` : ""}${userAgent ? `\nBrowser: ${userAgent}` : ""}${logsText ? `\n\nRecent console logs:\n${logsText}` : ""}`,
    });

    if (error) {
      console.error("Resend feedback notification email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending feedback notification email:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Tell the team a business applied for the ad spend giveaway.
 *
 * ⚠️ THIS EMAIL IS ALSO THE BACKUP COPY OF THE APPLICATION, which is why it
 * carries every field rather than a link to go and look. The route sends it even
 * when the database write failed, and `saved: false` is what says so — so a
 * dropped table, a revoked key or a migration that never got applied costs us a
 * row in Postgres and not the applicant. Anything added to the form has to be
 * added here too or it exists in exactly one place again.
 *
 * ⚠️ replyTo IS THE APPLICANT, NOT US. Someone who applies and then gets a reply
 * from a real person within the hour is the single warmest conversation this
 * campaign produces, and a no-reply address throws it away. Same reasoning as
 * the free-tool report emails.
 *
 * @param {{ firstName: string, lastName: string, email: string, phone: string,
 *   websiteUrl: string, arr: string, saved: boolean, source?: Object|null }} args
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendGiveawayApplicationEmail({
  firstName,
  lastName,
  email,
  phone,
  websiteUrl,
  arr,
  saved = true,
  source = null,
}) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping giveaway application email");
      return { success: false, error: "Email service not configured" };
    }

    const to = process.env.GIVEAWAY_NOTIFY_EMAIL || process.env.CONTACT_NOTIFY_EMAIL || "team@blot.dev";
    const name = `${firstName} ${lastName}`.trim();
    const sourceJson =
      source && Object.keys(source).length
        ? escapeHtml(JSON.stringify(source, null, 2))
        : null;

    // A row that did not save needs to be obvious in the subject line, because
    // the subject is all anyone reads on a phone.
    const flag = saved ? "" : "[NOT SAVED] ";

    const row = (label, value) => `
      <tr>
        <td style="padding:8px 12px 8px 0;font-size:13px;color:#6a6a6a;white-space:nowrap;vertical-align:top;">${label}</td>
        <td style="padding:8px 0;font-size:15px;color:#1a1a1a;font-weight:500;">${value}</td>
      </tr>`;

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      replyTo: email,
      subject: `${flag}Giveaway application: ${name} (${escapeHtml(arr)})`.slice(0, 120),
      html: `
        <!DOCTYPE html>
        <html>
          <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
          <body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#fff;">
            <table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
              <table role="presentation" style="max-width:600px;margin:0 auto;width:100%;"><tr><td>
                <p style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:#7c5cff;margin:0 0 8px;">Giveaway application</p>
                <h1 style="font-size:22px;font-weight:600;color:#1a1a1a;margin:0 0 4px;line-height:1.3;">${escapeHtml(name)}</h1>
                <p style="font-size:15px;color:#6a6a6a;margin:0 0 24px;">Confirmed US based, product business, and agreed to the case study.</p>

                ${
                  saved
                    ? ""
                    : `<div style="background:#fdf2f2;border:1px solid #f5c6c6;border-radius:8px;padding:16px;margin:0 0 20px;">
                         <p style="font-size:15px;line-height:1.6;color:#8a2b2b;margin:0;">
                           <strong>This did not save to the database.</strong> This email is the only copy.
                           Check that the giveaway_applications migration has been applied.
                         </p>
                       </div>`
                }

                <table role="presentation" style="width:100%;border-collapse:collapse;background:#f8f8f8;border-radius:8px;padding:8px;">
                  <tr><td style="padding:12px 16px;">
                    <table role="presentation" style="width:100%;border-collapse:collapse;">
                      ${row("Email", `<a href="mailto:${escapeHtml(email)}" style="color:#7c5cff;text-decoration:none;">${escapeHtml(email)}</a>`)}
                      ${row("Phone", `<a href="tel:${escapeHtml(phone.replace(/[^\d+]/g, ""))}" style="color:#7c5cff;text-decoration:none;">${escapeHtml(phone)}</a>`)}
                      ${row("Website", `<a href="${escapeHtml(websiteUrl)}" style="color:#7c5cff;text-decoration:none;">${escapeHtml(websiteUrl)}</a>`)}
                      ${row("Revenue", escapeHtml(arr))}
                    </table>
                  </td></tr>
                </table>

                ${sourceJson ? `<p style="font-size:13px;color:#6a6a6a;margin:20px 0 6px;">Came from</p><pre style="background:#f8f8f8;border-radius:8px;padding:16px;font-size:12px;line-height:1.5;color:#1a1a1a;overflow-x:auto;white-space:pre-wrap;">${sourceJson}</pre>` : ""}

                <p style="font-size:14px;line-height:1.6;color:#6a6a6a;margin:24px 0 0;">
                  Reply to this email and it goes straight to them.
                </p>
              </td></tr></table>
            </td></tr></table>
          </body>
        </html>
      `,
      text: `Giveaway application${saved ? "" : " [NOT SAVED TO DATABASE - this email is the only copy]"}

${name}
Email:   ${email}
Phone:   ${phone}
Website: ${websiteUrl}
Revenue: ${arr}

Confirmed US based, product business, and agreed to the case study.
${sourceJson ? `\nCame from:\n${JSON.stringify(source, null, 2)}\n` : ""}
Reply to this email and it goes straight to them.`,
    });

    if (error) {
      console.error("Resend giveaway application email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending giveaway application email:", error);
    return { success: false, error: error.message };
  }
}
