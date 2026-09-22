/**
 * The first email Blot ever sends: an analysis nobody asked for, already done.
 *
 * ⚠️ IT CARRIES THE NUMBER, UNLIKE THE SCHEDULED REPORT NEXT DOOR. That one is a
 * doorbell on purpose — a verdict in an inbox has none of the funnel behind it and
 * nothing there can be approved. But that rule is for a recurring report to an owner
 * who already trusts the habit. This is cold first contact with someone who has never
 * seen Blot do anything, so the email has to be the proof. The subject is their own
 * cost per result; see activationCopy.js.
 *
 * ⚠️ IT SAYS BLOT PAID FOR IT, IN WORDS. An owner-operator who finds an analysis they
 * did not run will wonder what it cost them. Answering that before they ask is worth
 * a line, and it is also true: the run goes through the public spend meter.
 */

import { getResendClient, getAppUrl } from "./resend";
import { activationSubject, activationBody } from "@/services/activation/activationCopy";

/** HTML-escape anything that came from a model or a user-typed name. */
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

/**
 * @param {object} args
 * @param {string} args.to
 * @param {string} args.campaignName
 * @param {string} args.campaignEntityId - the UUID the Report tab is addressed by
 * @param {object} args.signal           - the persisted `break_even_signal`
 * @param {string} [args.currency]       - the ad account's currency
 */
export async function sendActivationEmail({ to, campaignName, campaignEntityId, signal, currency }) {
  const resend = getResendClient();
  if (!resend || !to) return { success: false, error: "Email not configured" };

  const appUrl = getAppUrl();
  const link = `${appUrl}/home?panel=campaigns&cid=${encodeURIComponent(campaignEntityId)}&tab=report`;
  const subject = activationSubject({ campaignName, signal, currency });
  const body = activationBody({ campaignName });

  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
    to: [to],
    subject,
    html: buildHtml({ link, subject, body, appUrl }),
    text: [
      subject,
      "",
      body,
      "",
      `Open the full report: ${link}`,
      "",
      "We ran this one on us. Nothing on Meta has been changed, and no credits were used.",
    ].join("\n"),
  });

  if (error) {
    console.error("[email] Activation error:", error);
    return { success: false, error: error.message };
  }
  return { success: true, data, subject };
}

function buildHtml({ link, subject, body, appUrl }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#fff;">
<table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
<table role="presentation" style="max-width:600px;margin:0 auto;width:100%;">
<tr><td>
<h1 style="font-size:22px;font-weight:600;color:#1a1a1a;margin:0 0 12px 0;line-height:1.3;">${esc(subject)}</h1>
<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 24px 0;">${esc(body)}</p>
<a href="${link}" style="display:inline-block;padding:12px 32px;background-color:rgb(42,42,46);color:#fff;text-decoration:none;border-radius:6px;font-size:16px;font-weight:500;">Open the full report</a>
<p style="font-size:13px;color:#999;margin:24px 0 0 0;">We ran this one on us, so it used none of your credits. Nothing on Meta has been changed, and any recommendation waits for you to approve it.</p>
<p style="font-size:13px;color:#999;margin:12px 0 0 0;">You're getting this once, because you connected Meta and had a campaign running. <a href="${appUrl}/home?panel=settings" style="color:#999;">Your settings</a>.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
