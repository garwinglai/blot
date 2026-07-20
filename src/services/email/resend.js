import { Resend } from "resend";

let _resend = null;
export function getResendClient() {
  if (!process.env.RESEND_API_KEY) return null;
  if (!_resend) _resend = new Resend(process.env.RESEND_API_KEY);
  return _resend;
}

// Get the app URL for logo and links
export const getAppUrl = () => {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "https://blot.dev";
};

/**
 * Send a referral invite — an email with the sender's referral link.
 * @param {{ to: string, link: string, fromName?: string }} args
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendReferralInviteEmail({ to, link, fromName }) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping referral email");
      return { success: false, error: "Email service not configured" };
    }
    const appUrl = getAppUrl();
    const inviter = fromName ? `${fromName} uses Blot` : "A friend uses Blot";
    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      subject: "You've been invited to Blot",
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
                    <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 28px 0;">
                      Blot is an AI creative strategist and media buyer that runs your ads end to end. Sign up to try it.
                    </p>
                    <a href="${link}" style="display:inline-block;background-color:#7c5cff;color:#ffffff;text-decoration:none;font-size:16px;font-weight:500;padding:12px 24px;border-radius:10px;">
                      Try Blot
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
 * Send a welcome email to a user who joins the waitlist
 * @param {string} email - The user's email address
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendWaitlistConfirmationEmail(email) {
  try {
    // Only send email if RESEND_API_KEY is configured
    if (!process.env.RESEND_API_KEY) {
      console.warn("RESEND_API_KEY not configured, skipping email send");
      return { success: false, error: "Email service not configured" };
    }

    const appUrl = getAppUrl();

    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping waitlist email");
      return { success: false, error: "Email service not configured" };
    }
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [email],
      subject: "You're on the waitlist",
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Welcome to Blot</title>
          </head>
          <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #ffffff;">
            <table role="presentation" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 40px 20px;">
                  <table role="presentation" style="max-width: 600px; margin: 0 auto; width: 100%;">
                    <tr>
                      <td>
                        <h1 style="font-size: 28px; font-weight: 600; color: #1a1a1a; margin: 0 0 24px 0; line-height: 1.2;">
                          Thanks for joining the waitlist
                        </h1>
                        
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0 0 24px 0;">
                          We're launching on <strong>May 20, 2026</strong>, and as a waitlist member, you'll get:
                        </p>
                        
                        <ul style="font-size: 16px; line-height: 1.8; color: #4a4a4a; margin: 0 0 32px 0; padding-left: 24px;">
                          <li style="margin-bottom: 8px;"><strong>1 month free</strong> when we launch</li>
                          <li style="margin-bottom: 8px;"><strong>Early access</strong> to new features</li>
                        </ul>
                        
                        <div style="background-color: #f8f8f8; border-radius: 8px; padding: 24px; margin: 32px 0;">
                          <p style="font-size: 16px; line-height: 1.6; color: #1a1a1a; margin: 0 0 16px 0; font-weight: 500;">
                            What is Blot?
                          </p>
                          <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0;">
                            Blot is your high-performing Meta ads employee. It runs, monitors, and optimizes your campaigns, and surfaces the strategic decisions only you can make. <strong>You stay in control. Blot does the work.</strong>
                          </p>
                        </div>
                        
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 32px 0 0 0;">
                          We'll be in touch soon!
                        </p>
                        
                        <table role="presentation" style="margin: 32px 0 0 0; border-collapse: collapse;">
                          <tr>
                            <td>
                              <p style="font-size: 16px; line-height: 1.6; color: #1a1a1a; margin: 0 0 12px 0;">
                                Best,
                              </p>
                            </td>
                          </tr>
                          <tr>
                            <td>
                              <table role="presentation" style="border-collapse: collapse;">
                                <tr>
                                  <td style="padding-right: 12px; vertical-align: middle;">
                                    <img
                                      src="${appUrl}/blottie/tilting.png"
                                      alt="Blottie"
                                      width="48"
                                      height="48"
                                      style="width: 48px; height: 48px; display: block; border: 0;"
                                    />
                                  </td>
                                  <td style="vertical-align: middle;">
                                    <span style="font-size: 16px; line-height: 1.6; color: #4a4a4a;">The Blot Team</span>
                                  </td>
                                </tr>
                              </table>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                    
                    <!-- Divider -->
                    <tr>
                      <td style="padding-top: 48px; border-top: 1px solid #e5e5e5;"></td>
                    </tr>
                    
                    <!-- Footer -->
                    <tr>
                      <td style="padding-top: 24px; text-align: center;">
                        <p style="font-size: 14px; color: #999; margin: 0;">
                          You're receiving this because you signed up for the Blot waitlist.
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </body>
        </html>
      `,
      text: `
Thanks for joining the waitlist

We're launching on May 20, 2026, and as a waitlist member, you'll get:
• 1 month free when we launch
• Early access to new features

What is Blot?

Blot is your high-performing Meta ads employee. It runs, monitors, and optimizes your campaigns, and surfaces the strategic decisions only you can make. You stay in control. Blot does the work.

We'll be in touch soon!

Best,
The Blot Team

You're receiving this because you signed up for the Blot waitlist.
      `.trim(),
    });

    if (error) {
      console.error("Resend error:", error);
      return { success: false, error: error.message };
    }

    console.log("Waitlist confirmation email sent:", data);
    return { success: true, data };
  } catch (error) {
    console.error("Error sending waitlist confirmation email:", error);
    return { success: false, error: error.message };
  }
}

/**
 * Notify the Blot team when someone joins the waitlist
 * @param {string} email - The new signup's email address
 * @returns {Promise<{success: boolean, error?: string}>}
 */
export async function sendWaitlistAdminNotification(email) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping waitlist admin notification");
      return { success: false, error: "Email service not configured" };
    }

    const to = process.env.WAITLIST_NOTIFY_EMAIL || "garwing@blot.dev";

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      replyTo: email,
      subject: `New waitlist signup: ${email}`,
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
                        <h1 style="font-size: 22px; font-weight: 600; color: #1a1a1a; margin: 0 0 16px 0;">New waitlist signup</h1>
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0;">
                          <strong style="color: #1a1a1a;">${email}</strong> just joined the waitlist.
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </body>
        </html>
      `,
      text: `New waitlist signup\n\n${email} just joined the waitlist.`,
    });

    if (error) {
      console.error("Resend waitlist admin notification error:", error);
      return { success: false, error: error.message };
    }

    return { success: true, data };
  } catch (error) {
    console.error("Error sending waitlist admin notification:", error);
    return { success: false, error: error.message };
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
 * Notify the Blot team when a user submits feedback (a bug report or a note)
 * from the in-app widget. Goes to team@blot.dev (override via FEEDBACK_NOTIFY_EMAIL).
 * Reply-to is the submitting user so a reply reaches them directly. Best-effort:
 * no RESEND key just no-ops so the feedback DB write is never blocked.
 *
 * @param {{ type: 'bug'|'note', message: string, stepsToReproduce?: string|null,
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
    const label = isBug ? "Bug report" : "Note";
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

export async function sendVerificationEmail(email, confirmationUrl) {
  try {
    const resend = getResendClient();
    if (!resend) {
      console.warn("RESEND_API_KEY not configured, skipping verification email");
      return { success: false, error: "Email service not configured" };
    }

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [email],
      subject: "Verify your email",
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
                        <h1 style="font-size: 24px; font-weight: 600; color: #1a1a1a; margin: 0 0 16px 0;">Verify your email</h1>
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0 0 24px 0;">
                          Click the button below to verify your email and finish signing up for Blot.
                        </p>
                        <a href="${confirmationUrl}" style="display: inline-block; padding: 12px 32px; background-color: rgb(42, 42, 46); color: #ffffff; text-decoration: none; border-radius: 6px; font-size: 16px; font-weight: 500;">
                          Verify Email
                        </a>
                        <p style="font-size: 14px; line-height: 1.6; color: #999; margin: 24px 0 0 0;">
                          This link expires in 24 hours. If you didn't sign up for Blot, you can ignore this email.
                        </p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </body>
        </html>
      `,
      text: `Verify your email\n\nClick this link to verify your email and finish signing up for Blot:\n${confirmationUrl}\n\nThis link expires in 24 hours. If you didn't sign up for Blot, you can ignore this email.`,
    });

    if (error) {
      console.error("Resend verification email error:", error);
      return { success: false, error: error.message };
    }

    return { success: true, data };
  } catch (error) {
    console.error("Error sending verification email:", error);
    return { success: false, error: error.message };
  }
}
