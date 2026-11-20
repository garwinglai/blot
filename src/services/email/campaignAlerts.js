import { getResendClient, getAppUrl } from "./resend";

const DEFAULT_PREFS = {
  account_issues: true,
  ad_rejections: true,
  ads_approved: true,
  performance_alerts: true,
  action_recommendations: true,
  // Fired when a customer list flips from matching → ready. The cron that polled
  // for this was removed in the 2026-09 cleanup (customer_lists had never held a
  // row); the "Check audience" button on the review card is what fires it now.
  // Defaults to true; user can disable in settings.
  audience_ready: true,
  // Fired when matching finishes but Meta reports the audience is too small
  // to deliver (delivery_status 300). Without this the upload looks silent.
  audience_too_small: true,
};

/**
 * Send a critical alert email to a user.
 */
export async function sendCriticalAlert(adminClient, userId, { title, body, campaignName, ctaPath = "/home", ctaLabel = "Open Blot" }) {
  const resend = getResendClient();
  if (!resend) return { success: false, error: "Email service not configured" };

  const { data: { user }, error: userErr } = await adminClient.auth.admin.getUserById(userId);
  if (userErr || !user?.email) return { success: false, error: "User email not found" };

  const appUrl = getAppUrl();
  const campaignLabel = campaignName ? `<p style="font-size:14px;color:#999;margin:0 0 16px 0;">${escapeHtml(campaignName)}</p>` : "";

  try {
    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [user.email],
      subject: title,
      html: buildHtml({ appUrl, title, body, campaignLabel, ctaPath, ctaLabel }),
      text: `${title}\n\n${campaignName ? campaignName + "\n\n" : ""}${body}\n\n${ctaLabel}: ${appUrl}${ctaPath}`,
    });

    if (error) {
      console.error("[email] Campaign alert error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (err) {
    console.error("[email] Campaign alert failed:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Check user preferences and send alert if category is enabled.
 * Fire-and-forget — catches all errors internally.
 */
export async function maybeSendAlert(adminClient, userId, category, payload) {
  try {
    const { data: bp } = await adminClient
      .from("business_profiles")
      .select("email_preferences")
      .eq("user_id", userId)
      .maybeSingle();

    const prefs = bp?.email_preferences || DEFAULT_PREFS;
    if (prefs[category] === false) return;

    await sendCriticalAlert(adminClient, userId, payload);
  } catch (err) {
    console.error(`[email] maybeSendAlert failed (${category}):`, err.message);
  }
}

// Titles and bodies carry names straight from Meta (campaigns, ads), so they are escaped.
const escapeHtml = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function buildHtml({ appUrl, title, body, campaignLabel, ctaPath, ctaLabel }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;background:#fff;">
<table role="presentation" style="width:100%;border-collapse:collapse;"><tr><td style="padding:40px 20px;">
<table role="presentation" style="max-width:600px;margin:0 auto;width:100%;">
<tr><td>
<h1 style="font-size:24px;font-weight:600;color:#1a1a1a;margin:0 0 16px 0;">${escapeHtml(title)}</h1>
${campaignLabel}
<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 24px 0;">${escapeHtml(body).replace(/\n/g, "<br>")}</p>
<a href="${appUrl}${ctaPath}" style="display:inline-block;padding:12px 32px;background-color:rgb(42,42,46);color:#fff;text-decoration:none;border-radius:6px;font-size:16px;font-weight:500;">${ctaLabel}</a>
<p style="font-size:13px;color:#999;margin:24px 0 0 0;">You can change email notification preferences in Settings.</p>
</td></tr>
</table>
</td></tr></table>
</body></html>`;
}
