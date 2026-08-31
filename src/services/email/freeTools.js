/**
 * The two emails the free tools send: prove your address, then here is your report.
 *
 * ⚠️ THESE ARE THE ONLY TWO, AND BOTH ARE ASKED FOR. Somebody typed their address
 * into a form and clicked a button; that is the whole permission, and it does not
 * extend to a drip sequence. blot.dev is our sending domain for real mail from a
 * real product (see project_blot_dev_email_auth) and it stays that way — the
 * moment it is used for cold outreach the domain's reputation takes everyone
 * else's transactional mail down with it.
 *
 * ⚠️ ONE REPORT TEMPLATE FOR ALL THREE TOOLS, because all three analyses emit the
 * same shape: findings, what is working, a summary and a verdict. A per-tool
 * template would drift into three different ideas of what a finding looks like.
 */

import { getResendClient, getAppUrl } from "./resend";
import { TOOL_BY_KEY } from "@/lib/tools/intake";
import { presentVerdict } from "@/lib/tools/resultShape";
import { callToAction } from "@/lib/tools/callToAction";

/**
 * ⚠️ team@, NOT onboarding@. A free-tool report is a reply from a person as far
 * as the reader is concerned, and it should be answerable — someone who writes
 * back with "what did you mean about my checkout" is the single warmest lead this
 * whole feature produces, and a no-reply address throws them away.
 */
const FROM = process.env.FREE_TOOLS_FROM_EMAIL || "Blot <team@blot.dev>";
const REPLY_TO = process.env.FREE_TOOLS_REPLY_TO || "team@blot.dev";

/** Anything user-supplied that lands in HTML. A business name is markup injection otherwise. */
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const SEVERITY_COLOR = {
  critical: "#c0392b",
  important: "#b9770e",
  minor: "#6b7280",
};

const shell = (inner) => `
  <!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
  <body style="margin:0;padding:40px 20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;background:#fff;color:#1a1a1a;">
    <div style="max-width:600px;margin:0 auto;">${inner}</div>
  </body></html>`;

/**
 * Email one: prove the address is real.
 *
 * ⚠️ THE LINK IS THE START BUTTON, NOT A RECEIPT, AND THE COPY HAS TO SAY SO.
 * Verification runs BEFORE the analysis so a fake address never costs us a
 * Firecrawl crawl and a vision call. That means someone who ignores this email
 * never gets their report and has no idea why — so this says, in the subject and
 * again in the button, that nothing has happened yet.
 */
export async function sendToolVerifyEmail({ email, tool, websiteUrl, token }) {
  try {
    const resend = getResendClient();
    if (!resend || !email || !token) {
      if (!resend) console.warn("RESEND_API_KEY not configured, skipping free-tool verify email");
      return { success: false, error: "Email service not configured" };
    }

    const meta = TOOL_BY_KEY[tool];
    const label = meta?.name || "analysis";
    const link = `${getAppUrl()}/tools/r/${token}`;

    const { data, error } = await resend.emails.send({
      from: FROM,
      to: [email],
      replyTo: REPLY_TO,
      subject: `Confirm your email to start your ${label.toLowerCase()}`,
      html: shell(`
        <h1 style="font-size:22px;font-weight:600;margin:0 0 16px;">One click and Blot gets to work</h1>
        <p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 20px;">
          You asked Blot for a ${esc(label.toLowerCase())}${websiteUrl ? ` for <strong style="color:#1a1a1a;">${esc(websiteUrl)}</strong>` : ""}.
          Confirming your address is what starts it, so nothing has run yet.
        </p>
        <p style="margin:0 0 24px;">
          <a href="${link}" style="display:inline-block;background:#1a1a1a;color:#fff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 28px;border-radius:8px;">Start my ${esc(label.toLowerCase())}</a>
        </p>
        <p style="font-size:15px;line-height:1.6;color:#4a4a4a;margin:0 0 8px;">
          It takes about a minute. Keep the tab open and the report appears there, and we email you a copy.
        </p>
        <p style="font-size:14px;line-height:1.6;color:#6b7280;margin:0;">
          The link works once and expires in 24 hours. If you didn't ask for this, ignore it and nothing happens.
        </p>`),
      text: `You asked Blot for a ${label.toLowerCase()}${websiteUrl ? ` for ${websiteUrl}` : ""}. Confirming your address is what starts it, so nothing has run yet.

Start it here: ${link}

It takes about a minute. The link works once and expires in 24 hours. If you didn't ask for this, ignore it and nothing happens.`,
    });

    if (error) {
      console.error("Resend free-tool verify email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending free-tool verify email:", error);
    return { success: false, error: error.message };
  }
}

function findingRows(findings) {
  return (findings || [])
    .slice(0, 12)
    .map((f) => {
      const color = SEVERITY_COLOR[String(f?.severity || "").toLowerCase()] || SEVERITY_COLOR.minor;
      return `
        <div style="border-left:3px solid ${color};padding:2px 0 2px 14px;margin:0 0 20px;">
          <p style="font-size:16px;font-weight:600;line-height:1.4;margin:0 0 6px;color:#1a1a1a;">${esc(f?.action || f?.issue || "")}</p>
          ${f?.issue ? `<p style="font-size:15px;line-height:1.6;color:#4a4a4a;margin:0 0 6px;">${esc(f.issue)}</p>` : ""}
          ${f?.fix ? `<p style="font-size:15px;line-height:1.6;color:#4a4a4a;margin:0;">${esc(f.fix)}</p>` : ""}
        </div>`;
    })
    .join("");
}

/**
 * Email two: the report.
 *
 * ⚠️ THE FINDINGS ARE IN THE EMAIL, NOT BEHIND A LINK. A "view your report"
 * button with nothing under it is what every other free tool sends, and it reads
 * as a lead magnet rather than as work. The link is there for the full version
 * with the screenshots; the substance travels.
 */
export async function sendToolReportEmail({ email, tool, websiteUrl, result, token }) {
  try {
    const resend = getResendClient();
    if (!resend || !email || !result) {
      if (!resend) console.warn("RESEND_API_KEY not configured, skipping free-tool report email");
      return { success: false, error: "Email service not configured" };
    }

    const meta = TOOL_BY_KEY[tool];
    const label = meta?.name || "analysis";
    const link = token ? `${getAppUrl()}/tools/r/${token}` : `${getAppUrl()}/tools`;
    const findings = Array.isArray(result.findings) ? result.findings : [];
    const working = Array.isArray(result.working) ? result.working : [];
    const more = Math.max(0, findings.length - 12);
    // ⚠️ `verdict` IS A TOKEN, NOT A SENTENCE. presentVerdict turns it into this
    // tool's own words — "ready" is right for a page nobody has sent traffic to
    // and wrong for a campaign that has been spending for three weeks.
    const verdict = result.verdict ? presentVerdict(tool, result.verdict) : null;
    const verdictColor = verdict?.tone === "good" ? "#1e7a4b" : verdict?.tone === "bad" ? "#c0392b" : "#b9770e";
    /**
     * ⚠️ THE SAME MODULE THE REPORT PAGE USES, so the email and the page state
     * the same count and make the same offer. A reader opens one and then the
     * other; two different numbers would read as two different reports.
     */
    const cta = callToAction(tool, findings);

    const { data, error } = await resend.emails.send({
      from: FROM,
      to: [email],
      replyTo: REPLY_TO,
      // One subject per tool, from the catalog that already names them everywhere else.
      subject: meta?.emailSubject || `Here's your ${label.toLowerCase()}: Blot`,
      html: shell(`
        <h1 style="font-size:22px;font-weight:600;margin:0 0 6px;">${esc(label)}</h1>
        ${websiteUrl ? `<p style="font-size:14px;color:#6b7280;margin:0 0 24px;">${esc(websiteUrl)}</p>` : ""}

        ${verdict ? `<p style="font-size:17px;line-height:1.5;color:${verdictColor};font-weight:600;margin:0 0 12px;">${esc(verdict.label)}</p>` : ""}
        ${result.summary ? `<p style="font-size:16px;line-height:1.6;color:#4a4a4a;margin:0 0 28px;">${esc(result.summary)}</p>` : ""}

        ${findings.length ? `<h2 style="font-size:15px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;margin:0 0 16px;">What to change</h2>${findingRows(findings)}` : ""}
        ${more ? `<p style="font-size:14px;color:#6b7280;margin:0 0 24px;">Plus ${more} more in the full report.</p>` : ""}

        ${
          working.length
            ? `<h2 style="font-size:15px;font-weight:600;text-transform:uppercase;letter-spacing:0.04em;color:#6b7280;margin:28px 0 12px;">Already working</h2>
               <ul style="margin:0 0 24px;padding:0 0 0 20px;">${working
                 .slice(0, 6)
                 .map((w) => `<li style="font-size:15px;line-height:1.6;color:#4a4a4a;margin:0 0 6px;">${esc(typeof w === "string" ? w : w?.note || "")}</li>`)
                 .join("")}</ul>`
            : ""
        }

        <div style="border-top:1px solid #e5e7eb;margin:32px 0 0;padding:24px 0 0;">
          <p style="font-size:17px;font-weight:600;line-height:1.5;color:#1a1a1a;margin:0 0 6px;">${esc(cta.headline)}</p>
          <p style="font-size:13.5px;line-height:1.6;color:#6b7280;margin:0 0 10px;">${esc(cta.disclaimer)}</p>
          <p style="font-size:15px;line-height:1.6;color:#4a4a4a;margin:0 0 16px;">${esc(cta.ask)}</p>
          <p style="margin:0 0 8px;">
            <a href="${getAppUrl()}/start" style="display:inline-block;background:#1a1a1a;color:#fff;text-decoration:none;font-size:16px;font-weight:600;padding:14px 28px;border-radius:8px;">${esc(cta.button)}</a>
          </p>
          <p style="font-size:14px;color:#6b7280;margin:0 0 16px;">${esc(cta.note)}</p>
          <p style="font-size:14px;color:#6b7280;margin:0;">
            <a href="${link}" style="color:#6b7280;">Open the full report</a> with the screenshots. It stays up for 30 days.
            Reply to this email if you want a second opinion on any of it.
          </p>
        </div>`),
      text: [
        label,
        websiteUrl || "",
        "",
        verdict?.label || "",
        result.summary || "",
        "",
        findings.length ? "WHAT TO CHANGE" : "",
        ...findings.slice(0, 12).map((f) => `- ${f?.action || f?.issue || ""}\n  ${f?.issue || ""}\n  ${f?.fix || ""}`),
        more ? `\nPlus ${more} more in the full report.` : "",
        working.length ? `\nALREADY WORKING\n${working.slice(0, 6).map((w) => `- ${typeof w === "string" ? w : w?.note || ""}`).join("\n")}` : "",
        "",
        cta.headline,
        cta.disclaimer,
        cta.ask,
        `${cta.button} (${cta.note}): ${getAppUrl()}/start`,
        `Full report (30 days): ${link}`,
      ]
        .filter(Boolean)
        .join("\n"),
    });

    if (error) {
      console.error("Resend free-tool report email error:", error);
      return { success: false, error: error.message };
    }
    return { success: true, data };
  } catch (error) {
    console.error("Error sending free-tool report email:", error);
    return { success: false, error: error.message };
  }
}
