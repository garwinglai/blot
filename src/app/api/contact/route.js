import { NextResponse } from "next/server";
import { isBlockedBot } from "@/lib/security/botGate";
import { sendContactQuestionEmail } from "@/services";

export async function POST(request) {
  try {
    // Unauthenticated, and it sends mail to our own inbox. Without this it is a
    // spam relay that anyone can point at team@blot.dev.
    if (await isBlockedBot(request, "contact")) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }

    const { email, message } = await request.json();

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Please provide a valid email address" },
        { status: 400 }
      );
    }

    const trimmedMessage = (message || "").trim();
    if (!trimmedMessage) {
      return NextResponse.json(
        { error: "Please include your question" },
        { status: 400 }
      );
    }

    const result = await sendContactQuestionEmail({
      email: email.toLowerCase().trim(),
      message: trimmedMessage,
    });

    if (!result.success) {
      console.warn("Failed to send contact question:", result.error);
      return NextResponse.json(
        { error: "Couldn't send your question. Please try again." },
        { status: 500 }
      );
    }

    return NextResponse.json({ message: "Sent" }, { status: 200 });
  } catch (error) {
    console.error("Error processing contact question:", error);
    return NextResponse.json({ error: "An unexpected error occurred" }, { status: 500 });
  }
}
