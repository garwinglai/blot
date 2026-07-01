/**
 * Campaign-swap boundary — the hard demarcation injected into chat context when the campaign in
 * scope changes mid-conversation (a report "Chat with Blot" re-pin, a card, or the panel-scoped
 * open-A-close-open-B flow). The chat history above the boundary is about the PRIOR campaign;
 * without this marker a vague follow-up ("pause the worst ad?") can blend the old campaign's ad
 * names and numbers with the new one's data. The fresh grounding always swaps regardless — this
 * only stops the stale history from bleeding through.
 */

// Pure marker text. Kept separate from the DB lookup so the anti-drift wording is unit-testable.
export function campaignSwapMarker(prevLabel, nextLabel) {
  const prev = prevLabel || "a different campaign";
  return `\n\n[⚠️ CAMPAIGN SWITCH — the conversation above was about ${prev}. The owner has switched to ${nextLabel}. Every metric, ad, recommendation, and plan below is for ${nextLabel}. Do NOT carry numbers, ad names, or findings from ${prev} into your answer unless the owner explicitly asks you to compare the two. When they say "this campaign", "the ad", or "the underperformer", they mean ${nextLabel}.]\n`;
}

// A campaign's raw display name. Accepts a UUID (campaigns.id) or a numeric Meta campaign id —
// the same dual-key shape the pin/panel use. RLS scopes to the user. Returns null when unknown.
export async function resolveCampaignName(supabase, id) {
  if (!id) return null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const { data } = isUuid
    ? await supabase.from("campaigns").select("name").eq("id", id).maybeSingle()
    : await supabase.from("campaigns").select("name").eq("meta_campaign_id", id).maybeSingle();
  return data?.name || null;
}

// Quoted name for the swap marker.
async function campaignLabel(supabase, id) {
  const name = await resolveCampaignName(supabase, id);
  return name ? `"${name}"` : null;
}

/**
 * Resolve both campaign names and build the boundary marker. Returns "" when the NEW campaign
 * can't be named (better no marker than a vague one) — the fresh grounding still swaps regardless.
 */
export async function buildCampaignSwapBoundary(supabase, priorId, currentId) {
  const [prev, next] = await Promise.all([campaignLabel(supabase, priorId), campaignLabel(supabase, currentId)]);
  if (!next) return "";
  return campaignSwapMarker(prev, next);
}
