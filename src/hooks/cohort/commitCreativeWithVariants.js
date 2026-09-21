"use client";

/**
 * Client helper for "Use this creative" — the commit.
 *
 * Posts the chat preview entry to POST /api/cohort-drafts/:planId/use-creative,
 * which saves the approved 1:1 and binds it plus the copy into a cohort box.
 * (That route can also reshape into 4:5 / 9:16 first, but only behind
 * CREATIVE_MULTI_RATIO_ENABLED — off by default, since the extra generations
 * made every commit wait on two more image calls.) Mirrors bindCreative.js for
 * the post-success focus + revalidation events so the filled box appears live.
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
import { revalidateAssets } from "@/hooks/brand/useAssets";

export async function commitCreativeWithVariants({ messageId, entryId, creativeContext }) {
  if (!messageId) throw new Error("Missing message id");
  if (!entryId) throw new Error("Missing entry id");
  const ctx = creativeContext || {};
  const planId = ctx.plan_id;
  if (!planId) throw new Error("Missing plan id on creative context");

  // Tell the Ads page a commit is in flight for this box. The click happens in
  // chat, so without this the plan panel sits on an unchanged empty ad with no
  // sign anything is happening — and this call is not instant (it downloads the
  // preview into storage, and with CREATIVE_MULTI_RATIO_ENABLED it also
  // regenerates two more aspect ratios). Fired here rather than in the card so
  // the start and the end can't drift apart.
  const announce = (type, detail) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent(type, { detail: { planId, ...detail } }));
  };
  const adIndex = Number.isInteger(ctx.ad_index) ? ctx.ad_index : null;
  announce("blot:ad-commit-start", { adIndex });

  let json;
  try {
    const res = await fetch(
      `/api/cohort-drafts/${encodeURIComponent(planId)}/use-creative`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message_id: messageId,
          entry_id: entryId,
          ad_index: adIndex ?? undefined,
        }),
      },
    );
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody?.error || `Use creative failed (${res.status})`);
    }
    json = await res.json();
    /**
     * ⚠️ REFRESH THE LIBRARY BEFORE ANNOUNCING, NOT AFTER.
     *
     * This route writes new `assets` rows server-side, and the editor's assets cache
     * predates them — it is fetched once on page load and configured
     * `revalidateOnFocus: false` with a 60s dedupe, so nothing refetches it on its own.
     * `blot:ad-commit-end` is what tears the commit pane down and swaps the real
     * preview in, so revalidating after it leaves a visible window where the box points
     * at an id the editor cannot resolve into a picture.
     *
     * Same move, same reason, as AdRegenerationApprovalCard — whose comment says it
     * outright: "refresh it BEFORE the draft lands, or the box points at an id the
     * editor can't resolve into a picture yet."
     */
    await revalidateAssets().catch(() => {});
  } finally {
    // Always — a failed commit must clear the Ads page spinner too, or the box
    // spins forever on a request that already gave up.
    announce("blot:ad-commit-end", { adIndex });
  }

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
