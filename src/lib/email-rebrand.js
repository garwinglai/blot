import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

// Get the app URL for logo and links
const getAppUrl = () => {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL;
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  return "https://blot.dev";
};

/**
 * Send rebrand announcement email
 * @param {string} email - The recipient's email address
 * @returns {Promise<{success: boolean, error?: string, data?: any}>}
 */
export async function sendRebrandAnnouncementEmail(email) {
  try {
    if (!process.env.RESEND_API_KEY) {
      return { success: false, error: "Email service not configured" };
    }

    const appUrl = getAppUrl();
    const logoUrl = `${appUrl}/logo/Blot_LogoAndWordmark.png`;

    const { data, error } = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL || "Blot <onboarding@resend.dev>",
      to: [email],
      subject: "Following up on your waitlist signup",
      html: `
        <!DOCTYPE html>
        <html>
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>We've Rebranded to Blot</title>
          </head>
          <body style="margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #ffffff;">
            <table role="presentation" style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 40px 20px;">
                  <table role="presentation" style="max-width: 600px; margin: 0 auto; width: 100%;">
                    <!-- Logo -->
                    <tr>
                      <td style="padding: 20px; background-color: rgb(42, 42, 46); text-align: center; vertical-align: middle;">
                        <img 
                          src="${logoUrl}" 
                          alt="Blot" 
                          width="120" 
                          height="35" 
                          style="height: 45px; width: auto; max-width: 140px; display: block; margin: 0 auto; border: 0; vertical-align: middle;" 
                        />
                      </td>
                    </tr>
                    <tr>
                      <td style="padding-bottom: 20px;"></td>
                    </tr>
                    
                    <!-- Main Content -->
                    <tr>
                      <td>
                        <h1 style="font-size: 28px; font-weight: 600; color: #1a1a1a; margin: 0 0 24px 0; line-height: 1.2;">
                          We've rebranded to Blot
                        </h1>
                        
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0 0 24px 0;">
                          Hi there,
                        </p>
                        
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0 0 24px 0;">
                          You joined our waitlist a month ago when we were called <strong>Lumi</strong>. Since then, we've rebranded to <strong>Blot</strong> and moved to <strong>blot.dev</strong>. Same mission, new name.
                        </p>
                        
                        <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0 0 24px 0;">
                          We're launching in <strong>January 2026</strong>, and as one of our early waitlist members, you'll get:
                        </p>
                        
                        <ul style="font-size: 16px; line-height: 1.8; color: #4a4a4a; margin: 0 0 32px 0; padding-left: 24px;">
                          <li style="margin-bottom: 8px;"><strong>2 months free</strong> when we launch</li>
                          <li style="margin-bottom: 8px;"><strong>Early access</strong> to new features</li>
                        </ul>
                        
                        <div style="background-color: #f8f8f8; border-radius: 8px; padding: 24px; margin: 32px 0;">
                          <p style="font-size: 16px; line-height: 1.6; color: #1a1a1a; margin: 0 0 16px 0; font-weight: 500;">
                            What is Blot?
                          </p>
                          <p style="font-size: 16px; line-height: 1.6; color: #4a4a4a; margin: 0;">
                            Blot is your full-stack marketing agent. Tell it your marketing goals and vision, and it'll execute for you. Email lead generation, asset creation, ad posting, ad optimization — all with a single prompt.
                          </p>
                        </div>
                        
                        <!-- Blot Trail Logo -->
                        <div style="margin: 32px 0; text-align: center;">
                          <img 
                            src="${appUrl}/logo/Blot_Trail.png" 
                            alt="Blot Trail" 
                            width="1585" 
                            height="182" 
                            style="height: auto; width: 100%; max-width: 400px; display: block; margin: 0 auto; border: 0;" 
                          />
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
                                      src="${appUrl}/founders/gar.jpg" 
                                      alt="Garwing" 
                                      width="48" 
                                      height="48" 
                                      style="width: 48px; height: 48px; border-radius: 50%; object-fit: cover; display: block; border: 0;" 
                                    />
                                  </td>
                                  <td style="vertical-align: middle;">
                                    <span style="font-size: 16px; line-height: 1.6; color: #4a4a4a;">Garwing, ceo</span>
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
                          You're receiving this because you signed up for our waitlist.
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
We've rebranded to Blot

Hi there,

You joined our waitlist a month ago when we were called Lumi. Since then, we've rebranded to Blot and moved to blot.dev. Same mission, new name.

We're launching in January 2026, and as one of our early waitlist members, you'll get:
• 2 months free when we launch
• Early access to new features

What is Blot?

Blot is your full-stack marketing agent. Tell it your marketing goals and vision, and it'll execute for you. Email lead generation, asset creation, ad posting, ad optimization — all with a single prompt.

We'll be in touch soon!

Best,
Garwing, ceo

You're receiving this because you signed up for our waitlist.
      `.trim(),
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
