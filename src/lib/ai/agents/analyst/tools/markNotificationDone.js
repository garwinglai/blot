/**
 * mark_notification_done — let Blot clear the notification this chat was opened from.
 *
 * Notifications are severe warnings the user needs to act on. When the owner
 * confirms the issue is handled (they fixed it, or approved the fix Blot ran) or
 * explicitly asks to clear it, Blot calls this to remove it from the bell — the
 * same "Mark as done" the user can click manually.
 *
 * The target is the notification_id carried on the conversation
 * (metadata.notification_context.notification_id), so the model needs no id. Only
 * registered when the chat was opened from a notification. Human-in-the-loop:
 * confirm it's actually resolved first — never clear pre-emptively.
 */

import { tool } from "ai";
import { z } from "zod";

export function createMarkNotificationDoneTool(context) {
  const { supabase, userId, conversation } = context || {};
  const notifId = conversation?.metadata?.notification_context?.notification_id || null;

  return tool({
    description:
      "Clear the notification this chat was opened from, once its issue is resolved. Call ONLY " +
      "after the owner confirms it's handled (they fixed it, or approved a fix you ran) or asks " +
      "you to clear it — never pre-emptively. Removes the alert from their bell.",
    inputSchema: z.object({
      reason: z
        .string()
        .optional()
        .describe("Short note on why it's resolved, e.g. 'resumed and raised the spend cap'."),
    }),
    execute: async () => {
      if (!supabase || !userId || !notifId) {
        return { ok: false, message: "No notification is linked to this chat, so there's nothing to clear." };
      }
      const { error } = await supabase
        .from("notifications")
        .delete()
        .eq("user_id", userId)
        .eq("id", notifId);
      if (error) {
        console.error("[mark_notification_done] delete failed:", error.message);
        return { ok: false, message: "Couldn't clear the notification just now." };
      }
      return { ok: true, message: "Cleared that notification from your bell." };
    },
  });
}
