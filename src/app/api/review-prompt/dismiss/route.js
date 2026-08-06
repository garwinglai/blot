/**
 * POST /api/review-prompt/dismiss — user waved the testimonial card away.
 *
 * The count is incremented server-side from the stored row, not sent by the
 * client, so the permanent stop after the second dismissal can't be skipped by
 * a client that just never reports one.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { dismissTestimonialPrompt } from "@/lib/reviews/submitTestimonial";

export const runtime = "nodejs";

export async function POST() {
  const { user, error: authError } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { ok } = await dismissTestimonialPrompt({ userId: user.id });
  if (!ok) {
    return NextResponse.json({ error: "Couldn't save that" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
