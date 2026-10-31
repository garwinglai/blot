/**
 * What a turn left behind, read from the database, not the stream: `chat_messages` is what the
 * owner actually sees (project_done_means_durable). Also the pictures, the plan a build made,
 * and what the run spent.
 */
import { buttonsIn } from "./owner";

/** The cards a reply put on screen, in words the owner and the judge can read. Pure. */
export function cardsIn(meta = {}) {
  const pa = meta.pending_action;
  const pc = meta.prompt_for_choice;
  return [
    pa ? `approval card waiting: ${pa.payload?.action_type || pa.action || "action"}${pa.payload?.entity_name ? ` on ${pa.payload.entity_name}` : ""}${pa.reason ? ` (${pa.reason})` : ""}` : null,
    pc ? `choice card: ${pc.type || "choice"}${pc.display_text || pc.message ? ` "${pc.display_text || pc.message}"` : ""}` : null,
    meta.generated_images?.length ? `${meta.generated_images.length} ad image(s) shown` : null,
    meta.plan_id || meta.plan_data ? "campaign plan card shown" : null,
    meta.tool_error ? `error shown: ${String(meta.tool_error).slice(0, 120)}` : null,
  ].filter(Boolean);
}

/** Blot's reply to the owner's latest message: rows after the last owner row, in order. */
export async function latestReply(admin, conversationId) {
  const { data: rows } = await admin.from("chat_messages").select("role, content, metadata")
    .eq("conversation_id", conversationId).order("created_at");
  const lastOwner = (rows || []).findLastIndex((r) => r.role === "user");
  const blot = (rows || []).slice(lastOwner + 1).filter((r) => r.role === "assistant");
  const text = blot.map((r) => r.content || "").join("\n\n").trim();
  return {
    text,
    buttons: buttonsIn(text),
    cards: blot.flatMap((r) => cardsIn(r.metadata || {})),
    approval: blot.some((r) => r.metadata?.pending_action),
    images: blot.flatMap((r) => r.metadata?.generated_images || []),
    model: [...new Set(blot.map((r) => r.metadata?.served_by?.model).filter(Boolean))].join(", ") || null,
  };
}

/** A chat image to disk; the stored url may have expired, so it is signed again from storage. */
export async function saveChatImage(admin, { userId, conversationId, image, file, fs }) {
  const prefix = `${userId}/chat-generated/${conversationId}`;
  const { data: files } = await admin.storage.from("assets").list(prefix, { limit: 1000 });
  const hit = (files || []).find((f) => f.name.startsWith(image.id));
  const { data: blob } = hit ? await admin.storage.from("assets").download(`${prefix}/${hit.name}`) : { data: null };
  const bytes = blob ? Buffer.from(await blob.arrayBuffer()) : await fetch(image.url).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? Buffer.from(b) : null)).catch(() => null);
  if (!bytes) return null;
  fs.writeFileSync(file, bytes);
  return file;
}

/** The newest plan this account made since `since`, or null. */
export async function newPlan(admin, userId, since) {
  const { data } = await admin.from("campaign_plans").select("id, campaign_entity_id, status, created_at")
    .eq("user_id", userId).gte("created_at", since).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data || null;
}

/** What the account spent since `since`, in dollars (the owner and judge are not metered). */
export async function spentSince(admin, userId, since) {
  const { data } = await admin.from("credit_ledger").select("est_cost_usd").eq("user_id", userId).gte("created_at", since);
  return Math.round((data || []).reduce((a, r) => a + Number(r.est_cost_usd || 0), 0) * 100) / 100;
}
