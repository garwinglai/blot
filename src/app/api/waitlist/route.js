import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { sendWaitlistConfirmationEmail, sendWaitlistAdminNotification } from "@/services";

export async function POST(request) {
  try {
    const { email } = await request.json();

    // Validate email
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Please provide a valid email address" }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("waitlist")
      .insert([{ email: email.toLowerCase().trim() }])
      .select();

    if (error) {
      // Check if email already exists (duplicate key error)
      if (error.code === "23505") {
        return NextResponse.json(
          {
            alreadyExists: true,
            message: "You're already on the waitlist, we'll keep you updated!",
          },
          { status: 200 }
        );
      }

      console.error("Supabase error:", error);
      return NextResponse.json(
        { error: "Failed to join waitlist. Please try again." },
        { status: 500 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Send confirmation email (non-blocking - don't fail if email fails)
    try {
      const emailResult = await sendWaitlistConfirmationEmail(normalizedEmail);
      if (!emailResult.success) {
        console.warn("Failed to send waitlist confirmation email:", emailResult.error);
        // Continue anyway - user is still added to waitlist
      }
    } catch (emailError) {
      console.error("Error sending waitlist confirmation email:", emailError);
      // Continue anyway - user is still added to waitlist
    }

    // Notify the team of the new signup (non-blocking)
    try {
      const notifyResult = await sendWaitlistAdminNotification(normalizedEmail);
      if (!notifyResult.success) {
        console.warn("Failed to send waitlist admin notification:", notifyResult.error);
      }
    } catch (notifyError) {
      console.error("Error sending waitlist admin notification:", notifyError);
    }

    return NextResponse.json(
      { message: "Successfully joined the waitlist!", data },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error processing waitlist submission:", error);
    return NextResponse.json({ error: "An unexpected error occurred" }, { status: 500 });
  }
}
