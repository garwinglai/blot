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
