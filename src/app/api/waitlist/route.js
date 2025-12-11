import { NextResponse } from "next/server";
import { createClient } from "@/services/database/server";
import { sendWaitlistConfirmationEmail } from "@/services";

export async function POST(request) {
  try {
    const { email } = await request.json();

    // Validate email
    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Please provide a valid email address" }, { status: 400 });
    }

    // Insert email into waitlist table
    const supabase = await createClient();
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

    // Send confirmation email (non-blocking - don't fail if email fails)
    try {
      const emailResult = await sendWaitlistConfirmationEmail(email.toLowerCase().trim());
      if (!emailResult.success) {
        console.warn("Failed to send waitlist confirmation email:", emailResult.error);
        // Continue anyway - user is still added to waitlist
      }
    } catch (emailError) {
      console.error("Error sending waitlist confirmation email:", emailError);
      // Continue anyway - user is still added to waitlist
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
