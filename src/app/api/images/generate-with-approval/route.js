/**
 * POST /api/images/generate-with-approval
 * Run the image pipeline with an approved prompt (human-in-the-loop).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { buildBrandKit } from "@/lib/brand";
import { runImagePipeline } from "@/lib/ads/pipeline/v3";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // 5 min for multi-step pipeline

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { proposed_prompt, image_urls = [], conversation_id, aspect_ratio = "square" } = body;
    // Support both top-level and nested payload (when called via execute pattern)
    const prompt = proposed_prompt ?? body.payload?.proposed_prompt;
    const urls = image_urls?.length ? image_urls : body.payload?.image_urls ?? [];
    const convId = conversation_id ?? body.payload?.conversation_id;
    const ar = aspect_ratio ?? body.payload?.aspect_ratio ?? "square";

    if (!prompt?.trim()) {
      return NextResponse.json({ error: "proposed_prompt is required" }, { status: 400 });
    }
    if (!convId) {
      return NextResponse.json({ error: "conversation_id is required" }, { status: 400 });
    }

    const { data: conversation } = await supabase
      .from("conversations")
      .select("id")
      .eq("id", convId)
      .eq("user_id", user.id)
      .single();

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const brandKit = await buildBrandKit(supabase, user.id);

    const result = await runImagePipeline({
      userQuery: prompt,
      imageUrls: urls,
      brandKit,
      aspectRatio: ar,
      streamCallback: () => {},
    });

    if (!result.finalImageUrl) {
      return NextResponse.json({
        error: result.displayMarkdown || "Image generation failed",
      }, { status: 400 });
    }

    const { error: msgError } = await supabase
      .from("chat_messages")
      .insert({
        conversation_id: convId,
        role: "assistant",
        content: result.displayMarkdown,
        metadata: {},
      })
      .select()
      .single();

    if (msgError) {
      console.error("[generate-with-approval] Failed to save message:", msgError);
    }

    return NextResponse.json({
      image_url: result.finalImageUrl,
      display_markdown: result.displayMarkdown,
    });
  } catch (err) {
    console.error("[generate-with-approval]", err);
    return NextResponse.json(
      { error: err.message || "Image generation failed" },
      { status: 500 }
    );
  }
}
