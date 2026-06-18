/**
 * Synthesize a creative_context for a GENERIC image-tool output (edit_image,
 * generate_ad, compose_images, remove_background, replicate_ad, upscale_image)
 * when it runs during the creative phase, so its chat card renders "Use creative
 * for Ad N" instead of a plain "Save to library".
 *
 * Two cases:
 *   1. EDITING a prior creative (edit_image / remove_background / upscale_image /
 *      compose / replicate of an image Blot already generated). The edited image
 *      must stay on the SAME ad it was built for — "add a dog to Ad 3" should come
 *      back as "Use creative for Ad 3", not reset to Ad 1. We find the source
 *      image's prior envelope entry by storage path and inherit its full
 *      creative_context (ad box + copy + angle).
 *   2. A FRESH generic image with no inheritable source. We attach a MINIMAL
 *      context: the plan + the box the user is focused on (activeAdIndex), else
 *      the next open box. Null copy/angle means the bind PRESERVES whatever the
 *      box already holds.
 *
 * Returns null outside the creative phase, so the standalone image-studio path
 * keeps its plain "Save to library" behavior. Wired into emitGeneratedImage so
 * every image tool inherits this without per-tool changes.
 */

import { loadDraft } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { resolveTargetAdIndex } from "@/lib/ai/agents/blot/creativePhase/generation/resolveTargetAdIndex";
import { getCreativeContext } from "@/lib/ai/shared/generatedImagesEnvelope";

// Storage path of a (possibly signed) URL — stable across signed-URL re-signing,
// so an edited image matches the original entry even if the token rotated.
function urlPath(u) {
  try {
    return new URL(u).pathname;
  } catch {
    return u || null;
  }
}

// Find the creative_context of a prior generated image in this conversation
// whose URL matches the source the tool is editing. This is what keeps an
// edit/upscale/cutout pinned to the SAME ad box (and copy/angle) it was built
// for, instead of collapsing to "the first open box".
async function inheritFromSource(ctx, sourceImageUrl) {
  const path = urlPath(sourceImageUrl);
  if (!path) return null;
  const { supabase, conversationId } = ctx;
  if (!supabase || !conversationId) return null;

  const { data: messages, error } = await supabase
    .from("chat_messages")
    .select("metadata")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(80);
  if (error || !Array.isArray(messages)) return null;

  for (const m of messages) {
    const imgs = m.metadata?.generated_images;
    if (!Array.isArray(imgs)) continue;
    const match = imgs.find((e) => urlPath(e?.url) === path && getCreativeContext(e));
    if (match) return getCreativeContext(match);
  }
  return null;
}

export async function resolveImageCreativeContext(ctx, sourceImageUrl = null) {
  if (!ctx?.creativePhase || !ctx?.creativePhasePlanId) return null;
  const { supabase, userId, creativePhasePlanId: planId, activeAdIndex } = ctx;
  if (!supabase || !userId) return null;

  // Editing a prior creative? Keep it on its own ad box + copy.
  const inherited = await inheritFromSource(ctx, sourceImageUrl);
  if (inherited && inherited.plan_id === planId) return inherited;

  let adIndex = null;
  try {
    const { creatives } = await loadDraft(supabase, userId, planId);
    // Prefer the box the user is focused on (refine the same ad); else the next
    // open box. resolveTargetAdIndex returns null when there's nothing to fill.
    adIndex = resolveTargetAdIndex(creatives, { adIndex: activeAdIndex });
  } catch (err) {
    console.warn("[resolveImageCreativeContext] draft load failed:", err?.message);
  }

  return {
    plan_id: planId,
    ad_index: Number.isInteger(adIndex) ? adIndex : null,
    // Null copy/angle/cta: the bind preserves whatever the box already holds.
    angle: null,
    copy: null,
    cta: null,
  };
}
