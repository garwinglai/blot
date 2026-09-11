/**
 * POST /api/tutorial/choice — write Blot's answer to a picked walkthrough choice
 * into the tutorial thread as a real message.
 *
 * ⚠️ IT EXISTS SO THE ANSWER LANDS AT THE BOTTOM. These three answers used to be
 * part of the derived transcript, which renders above every message in the
 * thread — so picking the second choice after twenty turns of real conversation
 * put Blot's reply at the TOP, above the chat it was answering. A turn that
 * happens during a conversation has to be a row in it. See choiceMessage.js.
 *
 * ⚠️ THE MARKER IS THE PAYLOAD. The row stores which choice was picked and one or
 * two sentences of plain text; the prose, the ranked list and the copy box are
 * still built from TUTORIAL_SCRIPT when it renders. Storing the whole block would
 * put a screen of walkthrough prose into the history of every later request.
 *
 * ⚠️ IDEMPOTENT, BECAUSE TWO SURFACES PICK. The dock above the composer and the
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
} from "@/lib/tutorial/choiceMessage";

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
   * ⚠️ AN ALLOWLIST, NOT A STRING. `task` decides what renders, so anything the
   * script does not define must never reach the column — same rule DONE_KEYS
   * holds for progress.
   */
  const task = taskForChoiceId(body?.task);
  if (!task) return NextResponse.json({ error: "unknown_task" }, { status: 422 });

  /**
   * ⚠️ THE WALKTHROUGH LIVES IN `user_profiles.getting_started.tutorial`, not in
   * a table of its own. Same read GET /api/tutorial does; `conversation_id` is
   * written there by linkConversation when the thread is created.
   */
  const { data: profile } = await supabase
    .from("user_profiles")
    .select("getting_started")
    .eq("user_id", user.id)
    .single();

  const conversationId = profile?.getting_started?.tutorial?.conversation_id;
  /**
   * No thread yet means the walkthrough has not been linked to a conversation.
   * Nothing to append to, and nothing is wrong — the pick itself is already
   * recorded on progress, which is what ticks the row.
   */
  if (!conversationId) return NextResponse.json({ skipped: "no_conversation" });

  // RLS on conversations enforces ownership; this confirms the thread is theirs
  // before anything is written into it.
  const { data: conversation } = await supabase
    .from("conversations")
    .select("id")
    .eq("id", conversationId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!conversation) return NextResponse.json({ skipped: "no_conversation" });

  // Already said. See the idempotency note above.
  const { data: existing } = await supabase
    .from("chat_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .contains("metadata", { [CHOICE_META_KEY]: task.id })
    .limit(1);
  if (existing?.length) {
    return NextResponse.json({ skipped: "already_said", messageId: existing[0].id });
  }

  const { data: message, error } = await supabase
    .from("chat_messages")
    .insert({
      conversation_id: conversationId,
      role: "assistant",
      content: choiceMessageContent(task),
      metadata: { [CHOICE_META_KEY]: task.id },
    })
    .select("id")
    .single();

  if (error) {
    /**
     * ⚠️ NOT FATAL TO THE PICK. The task is already ticked on progress, so the
     * checklist and the gate are correct either way; what is lost is the answer
     * in the thread. Say so rather than failing the click.
     */
    console.warn("[tutorial] choice message insert failed:", error.message);
    return NextResponse.json({ error: "insert_failed" }, { status: 500 });
  }

  return NextResponse.json({ messageId: message.id });
}
