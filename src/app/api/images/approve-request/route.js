/**
 * POST /api/images/approve-request
 * Phase 1 stub: accepts approved ImageRequest, returns "Got it".
 * Later: persist for pipeline handoff, run image generation.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const { user, error: authError } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const image_request = body.image_request ?? body.payload?.image_request;

    if (!image_request || typeof image_request !== "object") {
      return NextResponse.json({ error: "image_request is required" }, { status: 400 });
    }

    // Phase 1: stub. Later persist and hand off to pipeline.
    return NextResponse.json({
      message: "Got it. Next step is being built.",
    });
  } catch (err) {
    console.error("[approve-request]", err);
    return NextResponse.json(
      { error: err.message || "Request failed" },
      { status: 500 }
    );
  }
}
