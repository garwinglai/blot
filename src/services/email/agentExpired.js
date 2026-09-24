/**
 * The email that says Blot stopped waiting for a campaign to launch.
 *
 * ⚠️ THIS ONE IS NOT A DOORBELL, UNLIKE THE REPORT EMAIL. There is no read to open and nothing
 * was found, so a link with no message would leave the owner working out for themselves why
 * their agent went quiet. The whole point is the sentence: your campaign never went live, so
 * the morning check is off, and here is the one thing that turns it back on.
 *
 * ⚠️ IT ANSWERS TO THE AGENT'S OWN EMAIL SWITCH, like the report does. The in-app notification
 * always fires (see pauseSchedule: an agent that stops silently is worse than one that never
 * existed) and the inbox is the channel the owner is allowed to decline.
 */

import { getResendClient, getAppUrl } from "./resend";

/** HTML-escape anything that came from a user-typed or Meta-sourced name. */
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

/** Names the campaign, because that is what someone scans an inbox for. */
export function expiredSubject(campaignName) {
  return `Blot stopped checking "${campaignName}"`;
}

/**
 * @param {object} args
 * @param {string} args.to
 * @param {string} args.scheduleName
 * @param {string} args.campaignName
 * @param {string} args.campaignEntityId
 * @param {number} args.days - how long it waited, so the copy and the rule can never disagree
 */
export async function sendAgentExpiredEmail({ to, scheduleName, campaignName, campaignEntityId, days }) {
  const resend = getResendClient();
  if (!resend || !to) return { success: false, error: "Email not configured" };

  const appUrl = getAppUrl();
  const link = `${appUrl}/home?panel=campaigns&cid=${encodeURIComponent(campaignEntityId)}`;
  const line = `${campaignName} has been sitting in Meta for ${days} days without going live. Blot checks every morning and there has been nothing to report, so it turned the check off.`;

  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
    to: [to],
    subject: expiredSubject(campaignName),
    html: buildHtml({ link, scheduleName, campaignName, appUrl, line }),
    text: [
      line,
      "",
      "Take the campaign live and turn the agent back on, and the morning reports start again.",
      "",
      `Open the campaign: ${link}`,
      "",
      `You're getting this because you set up "${scheduleName}" in Blot. Manage it in Settings > Auto Agent.`,
    ].join("\n"),
  });

  if (error) {
    console.error("[email] Agent expired error:", error);
    return { success: false, error: error.message };
  }
  return { success: true, data };
}

function buildHtml({ link, scheduleName, campaignName, appUrl, line }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#fff;">
<table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
<table role="presentation" style="max-width:600px;margin:0 auto;width:100%;">
<tr><td>
<h1 style="font-size:22px;font-weight:600;color:#1a1a1a;margin:0 0 12px 0;line-height:1.3;">Your morning check is off</h1>
<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 16px 0;">${esc(line).replace(esc(campaignName), `<strong style="color:#1a1a1a;">${esc(campaignName)}</strong>`)}</p>
<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 24px 0;">Take the campaign live and turn the agent back on, and the morning reports start again.</p>
<a href="${link}" style="display:inline-block;padding:12px 32px;background-color:rgb(42,42,46);color:#fff;text-decoration:none;border-radius:6px;font-size:16px;font-weight:500;">Open the campaign</a>
<p style="font-size:13px;color:#999;margin:24px 0 0 0;">Nothing on Meta has been changed.</p>
<p style="font-size:13px;color:#999;margin:12px 0 0 0;">You're getting this because you set up &ldquo;${esc(scheduleName)}&rdquo;. <a href="${appUrl}/home?panel=settings&amp;tab=scheduler" style="color:#999;">Change or turn off this agent</a>.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
