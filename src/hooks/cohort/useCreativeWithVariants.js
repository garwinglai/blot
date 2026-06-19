"use client";

/**
 * Client helper for "Use this creative" — the multi-aspect commit.
 *
 * Posts the chat preview entry to POST /api/cohort-drafts/:planId/use-creative,
 * which saves the 1:1 + generates the 4:5 / 9:16 variants server-side, then
 * binds the whole set into a cohort box. Mirrors bindCreative.js for the
 * post-success focus + revalidation events so the filled box appears live.
 *
 * Kept a plain async function (not a hook): the caller is a chat message card
 * whose plan_id + message_id come from the entry at click time.
 *
 * @param {Object} args
 * @param {string} args.messageId - chat_messages.id holding the envelope
 * @param {string} args.entryId   - generated_images[].id (the preview)
 * @param {Object} args.creativeContext - entry.creative_context: { plan_id, ad_index? }
 * @returns {Promise<{ draft, ad_index, status, counts, asset, warning? }>}
 */
export async function useCreativeWithVariants({ messageId, entryId, creativeContext }) {
  if (!messageId) throw new Error("Missing message id");
  if (!entryId) throw new Error("Missing entry id");
  const ctx = creativeContext || {};
  const planId = ctx.plan_id;
  if (!planId) throw new Error("Missing plan id on creative context");

  const res = await fetch(
    `/api/cohort-drafts/${encodeURIComponent(planId)}/use-creative`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message_id: messageId,
        entry_id: entryId,
        ad_index: Number.isInteger(ctx.ad_index) ? ctx.ad_index : undefined,
      }),
    },
  );
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(errBody?.error || `Use creative failed (${res.status})`);
  }
  const json = await res.json();

  // Focus the freshly-filled box and nudge the cohort draft hook (CreativesTab)
  // to refetch so the committed ad loads in without a manual refresh.
  if (typeof window !== "undefined") {
    if (Number.isInteger(json?.ad_index)) {
      const url = new URL(window.location.href);
      url.searchParams.set("ad", String(json.ad_index));
      window.history.replaceState(null, "", url.toString());
    }
    window.dispatchEvent(new CustomEvent("blot:chat-turn-complete"));
  }
  return json;
}
