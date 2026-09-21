/**
 * The report email: that it ran, which campaign, and a button to the read itself.
 *
 * ⚠️ THE VERDICT IS NOT IN HERE, DELIBERATELY. It used to be, and a live run showed
 * why that fails: the analyzer's opening paragraph became a 351-character subject
 * line and a wall of bold text where the message should be. Even fixed down to one
 * sentence, a verdict in an inbox is a conclusion with none of the funnel, segments
 * or per-ad numbers that justify it — half a thought, delivered where nobody can act
 * on it anyway.
 *
 * So this is a doorbell, not the report. It says an analysis ran, names the campaign,
 * and gets out of the way. The reading happens on the Report tab, which is also the
 * only place the recommendations can be approved.
 *
 * The button opens that campaign's Report tab directly, not the app's front door. A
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
 * The subject line: what ran, and which campaign it ran on.
 *
 * Names the campaign because that is what someone scans an inbox for — not the
 * agent's name, which means something only inside Blot.
 */
export function reportSubject(campaignName) {
  return `Analysis ran for "${campaignName}"`;
}

/**
 * @param {object} args
 * @param {string} args.to
 * @param {string} args.scheduleName      - what the owner called this agent
 * @param {string} args.campaignName
 * @param {string} args.campaignEntityId  - the UUID the Report tab is addressed by
 */
export async function sendScheduledReportEmail({
  to, scheduleName, campaignName, campaignEntityId,
}) {
  const resend = getResendClient();
  if (!resend || !to) return { success: false, error: "Email not configured" };

  const appUrl = getAppUrl();
  const link = `${appUrl}/home?panel=campaigns&cid=${encodeURIComponent(campaignEntityId)}&tab=report`;

  const { data, error } = await resend.emails.send({
    from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
    to: [to],
    subject: reportSubject(campaignName),
    html: buildHtml({ link, scheduleName, campaignName, appUrl }),
    text: [
      `Blot analyzed ${campaignName}.`,
      "",
      `Open the full report: ${link}`,
      "",
      `You're getting this because you set up "${scheduleName}" in Blot. Turn it off in Settings > Auto Agent.`,
    ].join("\n"),
  });

  if (error) {
    console.error("[email] Scheduled report error:", error);
    return { success: false, error: error.message };
  }
  return { success: true, data };
}

function buildHtml({ link, scheduleName, campaignName, appUrl }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#fff;">
<table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
<table role="presentation" style="max-width:600px;margin:0 auto;width:100%;">
<tr><td>
<h1 style="font-size:22px;font-weight:600;color:#1a1a1a;margin:0 0 12px 0;line-height:1.3;">Your analysis is ready</h1>
<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 24px 0;">Blot read <strong style="color:#1a1a1a;">${esc(campaignName)}</strong> and wrote up what changed and what to do next.</p>
<a href="${link}" style="display:inline-block;padding:12px 32px;background-color:rgb(42,42,46);color:#fff;text-decoration:none;border-radius:6px;font-size:16px;font-weight:500;">Open the full report</a>
<p style="font-size:13px;color:#999;margin:24px 0 0 0;">Nothing on Meta has been changed. Any recommendation waits for you to approve it.</p>
<p style="font-size:13px;color:#999;margin:12px 0 0 0;">You're getting this because you set up &ldquo;${esc(scheduleName)}&rdquo;. <a href="${appUrl}/home?panel=settings&amp;tab=scheduler" style="color:#999;">Change or turn off this agent</a>.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
