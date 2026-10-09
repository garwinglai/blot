/**
 * POST /api/tutorial/choice — write Blot's answer to a picked walkthrough choice
 * into the tutorial thread as a real message.
 *
 * ⚠️ It exists so the answer lands at the bottom. The derived transcript renders
 * above every message in the thread, so a turn that happens during a conversation
 * has to be a real row in it, not part of that transcript — otherwise it renders
 * above the chat it was answering. See choiceMessage.js.
 *
 * ⚠️ The marker is the payload. The row stores which choice was picked and one or
 * two sentences of plain text; the prose, the ranked list and the copy box are
 * still built from TUTORIAL_SCRIPT when it renders. Storing the whole block would
 * put a screen of walkthrough prose into the history of every later request.
 *
 * ⚠️ Idempotent, because two surfaces pick. The dock above the composer and the
 * card inside the last step both write the same signal, and the owner can press a
 * row that is already ticked. A second row saying the same thing would read as
 * Blot repeating itself.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  CHOICE_META_KEY,
  choiceMessageContent,
  taskForChoiceId,
  tutorialTaskOf,
} from "@/lib/tutorial/choiceMessage";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body = {};
  try {
    body = await request.json();
  } catch {
    // Falls through to the allowlist below, which refuses an empty task.
  }

  /**
   * ⚠️ An allowlist, not a string. `task` decides what renders, so anything the
   * script does not define must never reach the column — same rule DONE_KEYS
   * holds for progress.
   */
  const task = taskForChoiceId(body?.task);
  if (!task) return NextResponse.json({ error: "unknown_task" }, { status: 422 });

  /**
   * ⚠️ The walkthrough lives in `user_profiles.getting_started.tutorial`, not in
   * a table of its own. Same read GET /api/tutorial does; `conversation_id` is
   * written there by linkConversation when the thread is created.
   */
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", user.id)
    .single();

  /**
   * ⚠️ A TASK'S WORDS GO TO THE TASK'S OWN CHAT (see tutorialTaskOf): its
   * result's beat lands where the work happened. The chat itself is made at the
   * pick (/api/tutorial/task-chat). The finale, and an account from before task
   * chats, use the tutorial's thread.
   */
  const gs = profile?.getting_started || {};
  const taskKey = tutorialTaskOf(task);
  const conversationId = (taskKey && gs.tutorial?.task_conversations?.[taskKey]) || gs.tutorial?.conversation_id;
  /**
   * No thread yet means the walkthrough has not been linked to a conversation.
   * Nothing to append to, and nothing is wrong — the pick itself is already
   * recorded on progress, which is what ticks the row.
   */
  if (!conversationId) return NextResponse.json({ skipped: "no_conversation" });

  /**
   * Ownership and "already said", asked together: neither depends on the other.
   * RLS on conversations enforces ownership; the first confirms the thread is
   * theirs before anything is written into it.
   */
  const [{ data: conversation }, { data: existing }] = await Promise.all([
    supabase.from("conversations").select("id").eq("id", conversationId).eq("user_id", user.id).maybeSingle(),
    supabase
      .from("chat_messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .contains("metadata", { [CHOICE_META_KEY]: task.id })
      .limit(1),
  ]);
  if (!conversation) return NextResponse.json({ skipped: "no_conversation" });
  if (existing?.length) {
    return NextResponse.json({ skipped: "already_said", messageId: existing[0].id, conversationId });
  }

  const { data: message, error } = await supabase
    .from("chat_messages")
    .insert({
      // The id the browser already shows the row under (see sayInThread), so the
      // refetch after this finds the same row instead of remounting it.
      ...(UUID.test(body?.id || "") ? { id: body.id } : {}),
      conversation_id: conversationId,
      role: "assistant",
      content: choiceMessageContent(task),
      metadata: { [CHOICE_META_KEY]: task.id },
    })
    .select("id")
    .single();

  if (error) {
    /**
     * ⚠️ Not fatal to the pick. The task is already ticked on progress, so the
     * checklist and the gate are correct either way; what is lost is the answer
     * in the thread. Say so rather than failing the click.
     */
    console.warn("[tutorial] choice message insert failed:", error.message);
    return NextResponse.json({ error: "insert_failed" }, { status: 500 });
  }

  return NextResponse.json({ messageId: message.id, conversationId });
}
