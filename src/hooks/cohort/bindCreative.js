"use client";

/**
 * Client helper for the "Use this creative" bind.
 *
 * Posts an approved creative (a saved asset + the angle/copy it was generated
 * with) into a cohort box via POST /api/cohort-drafts/:planId/bind, then fires
 * the same window event useCohortDraft already listens for so the CreativesTab
 * revalidates and the filled box appears live.
 *
 * Kept as a plain async function (not a hook) because the caller is a chat
 * message card whose plan_id comes from the entry at click time, not from
 * component mount — a planId-keyed hook wouldn't fit.
 */

/**
 * @param {Object} args
 * @param {string} args.assetId - the saved asset uuid (the image to use)
 * @param {Object} args.creativeContext - entry.creative_context: { plan_id, ad_index?, angle, copy, cta }
 * @returns {Promise<{ draft, ad_index, status, counts }>}
 */
export async function bindCreativeFromEntry({ assetId, creativeContext }) {
  if (!assetId) throw new Error("Missing asset id");
  const ctx = creativeContext || {};
  const planId = ctx.plan_id;
  if (!planId) throw new Error("Missing plan id on creative context");

  const res = await fetch(
    `/api/cohort-drafts/${encodeURIComponent(planId)}/bind`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ad_index: Number.isInteger(ctx.ad_index) ? ctx.ad_index : undefined,
        angle: ctx.angle || null,
        asset_id: assetId,
        copy: ctx.copy || null,
        cta: ctx.cta || null,
      }),
    },
  );
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `Bind failed (${res.status})`);
  }
  const json = await res.json();

  // Focus the freshly-filled box and nudge the cohort draft hook
  // (CreativesTab) to refetch so the committed ad loads into the body without
  // a manual refresh. The `?ad=N` param is the single source of truth for the
  // focused ad; Next 15 picks up the replaceState change via useSearchParams.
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
