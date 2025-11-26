import { createClient } from "@/utils/supabase/server";
import { NextResponse } from "next/server";
import { sendRebrandAnnouncementEmail } from "@/lib/email-rebrand";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY);

/**
 * POST /api/admin/email
 * Send rebrand announcement emails
 * Requires admin authentication
 */
export async function POST(request) {
  try {
    const supabase = await createClient();

    // Check authentication
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check if user is admin
    const { data: profile, error: profileError } = await supabase
      .from("user_profiles")
      .select("is_admin")
      .eq("user_id", user.id)
      .single();

    if (profileError || !profile?.is_admin) {
      return NextResponse.json(
        { error: "Forbidden - Admin access required" },
        { status: 403 }
      );
    }

    const { type, email } = await request.json();

    if (type === "test") {
      // Send test email to specified email
      if (!email) {
        return NextResponse.json(
          { error: "Email address required for test" },
          { status: 400 }
        );
      }

      const result = await sendRebrandAnnouncementEmail(email);
      
      if (!result.success) {
        return NextResponse.json(
          { error: result.error || "Failed to send test email" },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        message: "Test email sent successfully",
        data: result.data,
      });
    }

    if (type === "send-all") {
      if (!process.env.RESEND_API_KEY) {
        return NextResponse.json(
          { error: "Resend API key not configured" },
          { status: 500 }
        );
      }

      try {
        // Get all emails from waitlist (these are also in Resend audience)
        const { data: waitlist, error: waitlistError } = await supabase
          .from("waitlist")
          .select("email");

        if (waitlistError) {
          return NextResponse.json(
            { error: "Failed to fetch contacts from waitlist" },
            { status: 500 }
          );
        }

        if (!waitlist || waitlist.length === 0) {
          return NextResponse.json(
            { error: "No contacts found in waitlist" },
            { status: 400 }
          );
        }

        const emails = waitlist.map((entry) => entry.email.toLowerCase().trim());
        const uniqueEmails = [...new Set(emails)]; // Remove duplicates
        
        const results = [];
        const errors = [];

        // Send emails in batches of 2 every 3 seconds to avoid rate limits
        // Resend allows 2 requests per second, so 2 per 3 seconds is safe
        for (let i = 0; i < uniqueEmails.length; i += 2) {
          const batch = uniqueEmails.slice(i, i + 2);
          const batchPromises = batch.map(async (email) => {
            const result = await sendRebrandAnnouncementEmail(email);
            return { email, ...result };
          });

          const batchResults = await Promise.all(batchPromises);
          batchResults.forEach((result) => {
            if (result.success) {
              results.push(result.email);
            } else {
              errors.push({ email: result.email, error: result.error });
            }
          });

          console.log(`Progress: Sent ${results.length}/${uniqueEmails.length} emails`);

          // Wait 3 seconds between batches (2 emails per 3 seconds = well within rate limit)
          if (i + 2 < uniqueEmails.length) {
            await new Promise((resolve) => setTimeout(resolve, 3000));
          }
        }

        return NextResponse.json({
          success: true,
          message: `Sent ${results.length} emails successfully`,
          sent: results.length,
          failed: errors.length,
          total: uniqueEmails.length,
          errors: errors.length > 0 ? errors.slice(0, 20) : undefined, // Limit errors shown
        });
      } catch (error) {
        console.error("Error sending batch emails:", error);
        return NextResponse.json(
          { error: "Failed to send emails", details: error.message },
          { status: 500 }
        );
      }
    }

    return NextResponse.json(
      { error: "Invalid type. Use 'test' or 'send-all'" },
      { status: 400 }
    );
  } catch (error) {
    console.error("Email API error:", error);
    return NextResponse.json(
      { error: "Internal server error", details: error.message },
      { status: 500 }
    );
  }
}

