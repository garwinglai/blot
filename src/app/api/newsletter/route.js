import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

// Lazy create Supabase client to avoid build-time errors
function getSupabase() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY
  );
}

/**
 * Validate email format
 */
function isValidEmail(email) {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

export async function POST(request) {
  try {
    const { email } = await request.json();

    // Validate email
    if (!email || typeof email !== "string") {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 }
      );
    }

    const trimmedEmail = email.trim().toLowerCase();

    if (!isValidEmail(trimmedEmail)) {
      return NextResponse.json(
        { error: "Please enter a valid email address" },
        { status: 400 }
      );
    }

    const supabase = getSupabase();

    // Check if email already exists
    const { data: existing, error: checkError } = await supabase
      .from("newsletter")
      .select("id")
      .eq("email", trimmedEmail)
      .single();

    if (checkError && checkError.code !== "PGRST116") {
      // PGRST116 = no rows found, which is expected for new subscribers
      console.error("Error checking newsletter:", checkError);
      return NextResponse.json(
        { error: "Failed to check subscription status" },
        { status: 500 }
      );
    }

    if (existing) {
      return NextResponse.json({
        success: true,
        alreadyExists: true,
        message: "You're already subscribed!",
      });
    }

    // Insert new subscriber
    const { error: insertError } = await supabase
      .from("newsletter")
      .insert({ email: trimmedEmail });

    if (insertError) {
      console.error("Error inserting newsletter subscriber:", insertError);
      return NextResponse.json(
        { error: "Failed to subscribe. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      alreadyExists: false,
      message: "Successfully subscribed!",
    });
  } catch (error) {
    console.error("Newsletter API error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred" },
      { status: 500 }
    );
  }
}
