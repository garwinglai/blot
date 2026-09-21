/**
 * The morning report email: what Blot found, and a button to the full read.
 *
 * ⚠️ DELIBERATELY SHORT. The temptation is to paste the whole analysis in, and it is
 * the wrong call twice over: the recommendations need the funnel and the segments on
 * screen before anyone acts on them, and an email nobody finishes is an email nobody
 * opens next week. Headline, one line, one button.
 *
 * The button opens the campaign's Report tab directly, not the app's front door. A
 * report that makes someone hunt for it has spent its one moment of attention on
 * navigation.
 */

import { getResendClient, getAppUrl } from "./resend";

/** HTML-escape anything that came from a model or a user-typed name. */
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
  ));
}

/**
 * @param {object} args
 * @param {string} args.to
 * @param {string} args.scheduleName      - what the owner called this watch
 * @param {string} args.campaignName
 * @param {string} args.campaignEntityId  - the UUID the Report tab is addressed by
 * @param {string} args.headline          - the analysis verdict, one line
 * @param {string} args.summary
 */
export async function sendScheduledReportEmail({
  to, scheduleName, campaignName, campaignEntityId, headline, summary,
}) {
  const resend = getResendClient();
  if (!resend || !to) return { success: false, error: "Email not configured" };

  const appUrl = getAppUrl();
  const link = `${appUrl}/home?panel=campaigns&cid=${encodeURIComponent(campaignEntityId)}&tab=report`;
  // The campaign, not the schedule's name, because that is what the reader is
  // scanning their inbox for. The schedule name is context inside.
  const subject = `${campaignName}: ${headline}`;

  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
    to: [to],
    subject,
    html: buildHtml({ link, scheduleName, campaignName, headline, summary, appUrl }),
    text: [
      headline,
      summary,
      "",
      `Open the full report: ${link}`,
      "",
      `You're getting this because you set up "${scheduleName}" in Blot. Turn it off in Settings > Scheduler.`,
    ].filter(Boolean).join("\n"),
  });

  if (error) {
    console.error("[email] Scheduled report error:", error);
    return { success: false, error: error.message };
  }
  return { success: true, data };
}

function buildHtml({ link, scheduleName, campaignName, headline, summary, appUrl }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#fff;">
<table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
<table role="presentation" style="max-width:600px;margin:0 auto;width:100%;">
<tr><td>
<p style="font-size:13px;color:#999;margin:0 0 8px 0;">${esc(campaignName)}</p>
<h1 style="font-size:24px;font-weight:600;color:#1a1a1a;margin:0 0 16px 0;line-height:1.3;">${esc(headline)}</h1>
${summary ? `<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 24px 0;">${esc(summary)}</p>` : ""}
<a href="${link}" style="display:inline-block;padding:12px 32px;background-color:rgb(42,42,46);color:#fff;text-decoration:none;border-radius:6px;font-size:16px;font-weight:500;">Open the full report</a>
<p style="font-size:13px;color:#999;margin:24px 0 0 0;">Blot read your campaign and wrote this up. Nothing has been changed on Meta — any recommendation waits for you to approve it.</p>
<p style="font-size:13px;color:#999;margin:12px 0 0 0;">You're getting this because you set up &ldquo;${esc(scheduleName)}&rdquo;. <a href="${appUrl}/home?panel=settings&amp;tab=scheduler" style="color:#999;">Change or turn off this schedule</a>.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
