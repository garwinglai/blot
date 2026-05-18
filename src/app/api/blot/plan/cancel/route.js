/**
 * POST /api/blot/plan/cancel
 *
 * Clears working_draft from conversation metadata. Deterministic — no LLM
 * call. Returns JSON so the frontend can refetch metadata + dismiss the
 * planning pill on the next render. The confirmation assistant message
 * appears via chat_messages refetch.
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { runPlanCancelTrigger } from "@/lib/ai/agents/blot/syntheticTriggers/planCancel";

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
    console.log("[blot:api:plan/cancel] request", { conversationId, userId: user.id });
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

    const result = await runPlanCancelTrigger({
      supabase,
      userId: user.id,
      conversationId,
      conversation,
    });

    if (!result.ok) {
      console.warn("[blot:api:plan/cancel] failed", { conversationId, error: result.error });
      return new Response(JSON.stringify({ error: result.error || "cancel_failed" }), {
        status: 409,
        headers: { "Content-Type": "application/json" },
      });
    }

    console.log("[blot:api:plan/cancel] success", {
      conversationId,
      message_id: result.assistantMessage?.id || null,
    });

    return new Response(
      JSON.stringify({ ok: true, message_id: result.assistantMessage?.id || null }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("[plan/cancel] error:", error);
    return new Response(
      JSON.stringify({ error: "Failed to cancel plan", details: error.message }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
}
