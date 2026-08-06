/**
 * GET  /api/review-prompt — should the testimonial card show, and why it fired.
 * POST /api/review-prompt — submit the testimonial and grant the credits.
 *
 * Eligibility is decided here, never on the client, so the chat card and the
 * campaign-page card always agree and neither can double-show.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { createAdminClient } from "@/services/database/admin";
import { evaluateReviewPrompt } from "@/lib/reviews/reviewPromptEligibility";
import { submitTestimonial } from "@/lib/reviews/submitTestimonial";
import { TESTIMONIAL_REWARD } from "@/lib/billing/creditConfig";

export const runtime = "nodejs";

const MAX_BODY_CHARS = 2000;

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ eligible: false });

  const result = await evaluateReviewPrompt({ userId: user.id, userCreatedAt: user.created_at, supabase });

  // Stamp first_prompted_at the first time we tell a client to show it, so the
  // dismissal cooldown has an anchor even if the user never interacts.
  if (result.eligible) {
    const admin = createAdminClient();
    await admin.from("testimonials").upsert(
      {
        user_id: user.id,
        first_prompted_at: new Date().toISOString(),
        trigger_reason: result.triggerReason,
      },
      { onConflict: "user_id", ignoreDuplicates: true }
    );
  }

  return NextResponse.json({
    eligible: result.eligible,
    reason: result.reason,
    triggerReason: result.triggerReason,
    credits: TESTIMONIAL_REWARD,
  });
}

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const payload = await request.json().catch(() => ({}));
  const rating = Number(payload?.rating);
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";

  if (!(rating >= 1 && rating <= 5)) {
    return NextResponse.json({ error: "Pick a rating from 1 to 5" }, { status: 400 });
  }
  if (!body) {
    return NextResponse.json({ error: "Tell us what changed" }, { status: 400 });
  }
  if (body.length > MAX_BODY_CHARS) {
    return NextResponse.json({ error: "That's a bit long. Trim it down." }, { status: 400 });
  }

  // Re-check eligibility server-side so a stale card can't pay out to someone
  // who already submitted, and so trigger_reason reflects the real moment.
  const gate = await evaluateReviewPrompt({ userId: user.id, userCreatedAt: user.created_at, supabase });
  if (!gate.eligible && gate.reason !== "cooling_down") {
    return NextResponse.json({ error: "This prompt is no longer open" }, { status: 409 });
  }

  const { granted, alreadySubmitted } = await submitTestimonial({
    userId: user.id,
    rating,
    body,
    consentPublic: payload?.consentPublic === true,
    triggerReason: gate.triggerReason,
  });

  return NextResponse.json({ ok: true, granted, alreadySubmitted });
}
