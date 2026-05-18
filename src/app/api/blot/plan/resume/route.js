/**
 * POST /api/blot/plan/resume
 *
 * Re-surfaces the next intake card for the conversation's working_draft.
 * Deterministic — no LLM call. Returns JSON; the client refetches
 * messages + conversation metadata to pick up the new assistant message
 * and updated working_draft state.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { runPlanResumeTrigger } from "@/lib/ai/agents/blot/syntheticTriggers/planResume";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { conversationId } = await request.json();
    console.log("[blot:api:plan/resume] request", { conversationId, userId: user.id });
    if (!conversationId) {
      return new Response(JSON.stringify({ error: "conversationId is required" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data: conversation, error: convError } = await supabase
      .from("conversations")
      .select("id, metadata")
      .eq("id", conversationId)
      .eq("user_id", user.id)
      .single();
    if (convError || !conversation) {
      return new Response(JSON.stringify({ error: "Conversation not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      });
    }

    const result = await runPlanResumeTrigger({
      supabase,
      userId: user.id,
      conversationId,
      conversation,
    });

    if (!result.ok) {
      console.warn("[blot:api:plan/resume] failed", { conversationId, error: result.error });
      return new Response(JSON.stringify({ error: result.error || "resume_failed" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    }

    console.log("[blot:api:plan/resume] success", {
      conversationId,
      message_id: result.assistantMessage?.id || null,
      card_type: result.cardType,
      is_complete: result.isComplete,
    });

    return new Response(
      JSON.stringify({
        ok: true,
        message_id: result.assistantMessage?.id || null,
        card_type: result.cardType,
        is_complete: result.isComplete,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("[plan/resume] error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to resume plan", details: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
