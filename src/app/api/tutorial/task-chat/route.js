/**
 * POST /api/tutorial/task-chat — make a tutorial task's own chat, under the id
 * the browser already opened it at.
 *
 * ⚠️ THE BROWSER IS ALREADY IN THIS CHAT. pickTask makes the id, opens the chat
 * and records it on progress at the click (so opening a task is instant), and
 * this runs alongside. The chat panel holds a missing chat it knows is pending
 * (see taskChats.js) instead of treating it as a bad link.
 *
 * No progress write here: the chat is recorded by the pick's own progress write,
 * so the two never race on getting_started.
 *
 * Idempotent: a retry, or a second tab, finds the row already made.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { TASK_IDS } from "@/lib/tutorial/tutorialSteps";
import { TUTORIAL_TASK_COPY } from "@/lib/tutorial/tutorialScript";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  if (!TASK_IDS.includes(body?.task) || !UUID.test(body?.id || "")) {
    return NextResponse.json({ error: "bad_request" }, { status: 422 });
  }

  // Titled for the task, so the first message sent there never renames it.
  const { error } = await supabase.from("conversations").insert({
    id: body.id,
    user_id: user.id,
    title: TUTORIAL_TASK_COPY[body.task].title,
    metadata: { tutorial_task: body.task },
  });

  if (error) {
    const { data: mine } = await supabase
      .from("conversations")
      .select("id")
      .eq("id", body.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (!mine) {
      console.warn("[tutorial] task chat create failed:", error.message);
      return NextResponse.json({ error: "create_failed" }, { status: 500 });
    }
  }

  return NextResponse.json({ conversationId: body.id });
}
