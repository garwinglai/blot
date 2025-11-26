import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

const getAppUrl = () => {
  if (process.env.NEXT_PUBLIC_APP_URL) return process.env.NEXT_PUBLIC_APP_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "https://blot.dev";
};

export async function sendRebrandAnnouncementEmail(email) {
  try {
    if (!process.env.RESEND_API_KEY) {
      return { success: false, error: "Email service not configured" };
    }

    const fromEmail = process.env.RESEND_FROM_EMAIL || "Garwing <gar@blot.dev>";

    const subject = "Your waitlist update";

    // SUPER SIMPLE HTML FOR PRIMARY INBOX
    const htmlContent = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 16px; color: #1a1a1a; line-height: 1.5;">
        <p>Hey - Garwing here.</p>

        <p>You signed up for the Lumi waitlist about a month ago, so I wanted to send a personal update.</p>

        <p>We've rebranded from Lumi to Blot and moved everything to <a href="https://blot.dev" style="color: #1a1a1a;">https://blot.dev</a>. Same mission, better name.</p>

        <p>Early access is planned for January, and you'll be in one of the first waves. I'll send your invite as soon as it's ready.</p>

        <p>All the best,<br>Garwing<br><br>--</p>
      </div>
    `.trim();

    // TEXT fallback version
    const textContent = `
Hey - Garwing here.

You signed up for the Lumi waitlist about a month ago, so I wanted to a personal update.

We've rebranded from Lumi to Blot and moved everything to https://blot.dev. Same mission, better name.

Early access is planned for January, and you'll be in one of the first waves. I'll send your invite as soon as it's ready.

All the best,
Garwing

--
    `.trim();

    const { data, error } = await resend.emails.send({
      from: fromEmail,
      to: [email],
      subject,
      html: htmlContent,
      text: textContent,
    });

    if (error) {
      console.error("Resend error:", error);
      return { success: false, error: error.message };
    }

    return { success: true, data };
  } catch (error) {
    console.error("Error sending rebrand announcement email:", error);
    return { success: false, error: error.message };
  }
}
