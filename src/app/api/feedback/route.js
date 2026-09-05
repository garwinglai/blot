import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { sendFeedbackNotificationEmail } from "@/services/email";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { type, message, stepsToReproduce, pageUrl, userAgent, viewport, consoleLogs } = body;

    // ⚠️ THE DB HAS THE SAME LIST AS A CHECK CONSTRAINT. Adding a type here
    // without the migration (20260905_feedback_feature_requests.sql) fails at
    // the insert, not here, and the user sees a 500 on a form that looked fine.
    if (!type || !["bug", "note", "feature"].includes(type)) {
      return NextResponse.json({ error: "Invalid feedback type" }, { status: 400 });
    }

    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    if (message.trim().length > 5000) {
      return NextResponse.json({ error: "Message is too long (max 5000 characters)" }, { status: 400 });
    }

    const { data: feedback, error } = await supabase
      .from("feedback")
      .insert({
        user_id: user.id,
        type,
        message: message.trim(),
        steps_to_reproduce: type === "bug" ? (stepsToReproduce || "").trim() || null : null,
        page_url: pageUrl || null,
        user_agent: userAgent || null,
        viewport: viewport || null,
        console_logs: Array.isArray(consoleLogs) ? consoleLogs.slice(0, 20) : [],
      })
      .select("id, type, created_at")
      .single();

    if (error) {
      console.error("Failed to save feedback:", error);
      return NextResponse.json({ error: "Failed to submit feedback" }, { status: 500 });
    }

    // Notify the team by email. Best-effort — never block the submit on email.
    try {
      await sendFeedbackNotificationEmail({
        type,
        message: message.trim(),
        stepsToReproduce: type === "bug" ? (stepsToReproduce || "").trim() || null : null,
        userEmail: user.email || null,
        pageUrl: pageUrl || null,
        userAgent: userAgent || null,
        viewport: viewport || null,
        consoleLogs: Array.isArray(consoleLogs) ? consoleLogs.slice(0, 20) : null,
      });
    } catch (emailError) {
      console.error("Failed to send feedback notification email:", emailError);
    }

    return NextResponse.json({ success: true, feedback });
  } catch (error) {
    console.error("Feedback API Error:", error);
    return NextResponse.json({ error: "An unexpected error occurred" }, { status: 500 });
  }
}
