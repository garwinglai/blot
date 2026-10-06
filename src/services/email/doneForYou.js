/**
 * The notification for a done-for-you request, to team@blot.dev.
 *
 * ⚠️ THIS EMAIL IS THE RECEIPT. The route sends it even when the database write
 * failed, flagged [NOT SAVED], because a lost sales lead costs far more than a
 * duplicate in an inbox. So it carries every field, not a link to go and look.
 *
 * ⚠️ replyTo IS THE PERSON WHO ASKED, so hitting reply starts the conversation.
 */

import { getResendClient, escapeHtml } from "./resend";

/**
 * @param {{ name: string, email: string, businessName: string, websiteUrl: string,
 *   heardFrom: string, adsManagedBy: string, monthlyAdBudget: string,
 *   origin: 'landing'|'billing', saved: boolean }} r  survey fields already as labels
 * @returns {Promise<{ success: boolean, error?: string }>}
 */
export async function sendDoneForYouRequestEmail(r) {
  try {
    const resend = getResendClient();
    if (!resend) return { success: false, error: "Email service not configured" };

    const to = process.env.DONE_FOR_YOU_NOTIFY_EMAIL || "team@blot.dev";
    const where = r.origin === "billing" ? "from inside the app" : "from the pricing page";
    const flag = r.saved ? "" : "[NOT SAVED] ";
    const rows = [
      ["Email", r.email],
      ["Business", r.businessName],
      ["Website", r.websiteUrl],
      ["Heard from", r.heardFrom],
      ["Ads run by", r.adsManagedBy],
      ["Ad budget", r.monthlyAdBudget],
    ];

    const { error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [to],
      replyTo: r.email,
      subject: `${flag}Done for you: ${r.businessName} (${r.monthlyAdBudget})`.slice(0, 120),
      html: `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;padding:40px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#fff;">
  <div style="max-width:600px;margin:0 auto;">
    <p style="font-size:12px;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:#7c5cff;margin:0 0 8px;">Done for you request</p>
    <h1 style="font-size:22px;font-weight:600;color:#1a1a1a;margin:0 0 4px;">${escapeHtml(r.name)}</h1>
    <p style="font-size:15px;color:#6a6a6a;margin:0 0 24px;">Sent ${where}.</p>
    ${r.saved ? "" : `<p style="background:#fdf2f2;border:1px solid #f5c6c6;border-radius:8px;padding:16px;color:#8a2b2b;margin:0 0 20px;"><strong>This did not save to the database.</strong> This email is the only copy. Check that the done_for_you_requests migration has been applied.</p>`}
    <table role="presentation" style="width:100%;border-collapse:collapse;background:#f8f8f8;border-radius:8px;">
      ${rows.map(([label, value]) => `<tr><td style="padding:10px 12px 10px 16px;font-size:13px;color:#6a6a6a;white-space:nowrap;vertical-align:top;">${label}</td><td style="padding:10px 16px 10px 0;font-size:15px;color:#1a1a1a;">${escapeHtml(value)}</td></tr>`).join("")}
    </table>
    <p style="font-size:14px;color:#6a6a6a;margin:24px 0 0;">Reply to this email and it goes straight to them.</p>
  </div>
</body></html>`,
      text: `Done for you request${r.saved ? "" : " [NOT SAVED TO DATABASE - this email is the only copy]"}\n\n${r.name}, sent ${where}\n\n${rows.map(([l, v]) => `${l}: ${v}`).join("\n")}\n\nReply to this email and it goes straight to them.`,
    });
    if (error) return { success: false, error: error.message };
    return { success: true };
  } catch (err) {
    console.error("[doneForYou] email failed:", err?.message);
    return { success: false, error: err?.message };
  }
}
