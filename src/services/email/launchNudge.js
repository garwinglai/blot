/**
 * The reminder that a pushed campaign is still waiting on Meta to be turned on.
 *
 * Blot pushes every campaign PAUSED so the owner can look it over (and answer Meta's AI box per
 * ad, which the API cannot set). So "on Meta, not live" is the normal state after a push, and
 * the day-1 note is the one that says there is a step left. The day-7 note says the clock is
 * running. The last word is agentExpired, on the day Blot stops checking.
 */

import { getResendClient, getAppUrl } from "./resend";

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

/** Keyed by LAUNCH_NUDGE_DAYS. Shared with the bell note so the two never disagree. */
export const NUDGE_COPY = {
  1: {
    subject: (name) => `"${name}" is on Meta and ready to go live`,
    heading: "One step left",
    line: (name) => `${name} is on Meta, paused so you can look it over first. Open it in Blot to check each ad, including whether to tick Meta's AI box, then turn it on in Ads Manager.`,
    next: "Your morning check starts the first morning after it goes live.",
  },
  7: {
    subject: (name) => `"${name}" still isn't live`,
    heading: "Still waiting",
    line: (name) => `${name} has been on Meta for 7 days without going live. Turn it on whenever you're ready and your morning check starts the next day.`,
    next: "If it isn't live in another 7 days, Blot stops checking and sends one last email.",
  },
};

export async function sendLaunchNudgeEmail({ to, stage, scheduleName, campaignName, campaignEntityId }) {
  const copy = NUDGE_COPY[stage];
  const resend = getResendClient();
  if (!copy || !resend || !to) return { success: false, error: "Email not configured" };

  const appUrl = getAppUrl();
  const link = `${appUrl}/home?panel=campaigns&cid=${encodeURIComponent(campaignEntityId)}`;
  const line = copy.line(campaignName);

  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
    to: [to],
    subject: copy.subject(campaignName),
    html: buildHtml({ link, scheduleName, campaignName, appUrl, line, copy }),
    text: [line, "", copy.next, "", `Open the campaign: ${link}`, "",
      `You're getting this because you set up "${scheduleName}" in Blot. Manage it in Settings > Auto Agent.`].join("\n"),
  });

  if (error) {
    console.error("[email] Launch nudge error:", error);
    return { success: false, error: error.message };
  }
  return { success: true, data };
}

function buildHtml({ link, scheduleName, campaignName, appUrl, line, copy }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#fff;">
<table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
<table role="presentation" style="max-width:600px;margin:0 auto;width:100%;">
<tr><td>
<h1 style="font-size:22px;font-weight:600;color:#1a1a1a;margin:0 0 12px 0;line-height:1.3;">${copy.heading}</h1>
<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 16px 0;">${esc(line).replace(esc(campaignName), `<strong style="color:#1a1a1a;">${esc(campaignName)}</strong>`)}</p>
<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 24px 0;">${copy.next}</p>
<a href="${link}" style="display:inline-block;padding:12px 32px;background-color:rgb(42,42,46);color:#fff;text-decoration:none;border-radius:6px;font-size:16px;font-weight:500;">Open the campaign</a>
<p style="font-size:13px;color:#999;margin:24px 0 0 0;">Nothing on Meta has been changed.</p>
<p style="font-size:13px;color:#999;margin:12px 0 0 0;">You're getting this because you set up &ldquo;${esc(scheduleName)}&rdquo;. <a href="${appUrl}/home?panel=settings&amp;tab=scheduler" style="color:#999;">Change or turn off this agent</a>.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
