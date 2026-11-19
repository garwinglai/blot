/**
 * "Regenerate ad" on the v2 road: the one writer redoes the ad (reviseAd), the parts asked for
 * come back as the card's proposals, and a picture redraw is drawn by renderV2Creative.
 *
 * ⚠️ A DIRECTION IS WHAT THE OWNER SAID, AND NO DIRECTION IS BLOT'S CALL (owner call 2026-10-02).
 * It used to knock the redraw off v2 onto the old art director, and nothing was drawn until a shot
 * was agreed. Now what they asked for goes to the writer, and "you decide" is a full answer.
 *
 * ⚠️ AN AD THE OWNER GAVE TO COPY IS REDONE HERE TOO (migration item 4, 2026-10-03): one dragged in
 * now, or the one the box was built from. It is read once for the writer and the drawing step sees
 * it, the same as chat. Blot redraws neither a carousel nor a video (it draws single images).
 * The owner's own finished image is redrawn here as well, around the product (item 6, 2026-10-05).
 */
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { buildAdProfile } from "@/lib/ads/creative/v2/adProfile";
import { reviseAd, otherAdLines } from "@/lib/ads/creative/v2/reviseAd";
import { renderV2Creative } from "@/lib/ads/creative/v2/render/renderV2Creative";
import { ideaToAd, chatRenderBudget } from "@/lib/ai/agents/blot/imageTools/makeChatAds";
import { writerDeadline } from "@/lib/ai/agents/blot/imageTools/turnClock";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";
import { currentCopyValue } from "@/lib/ads/cohortDraft/rowBaseline";
import { resolveBrandLogoUrl } from "@/lib/ads/creative/resolveBrandLogo";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { meterFor } from "@/lib/billing/credits";
import { resolveBoxMode } from "./buildCohortCreatives";
import { boxReference, readBoxReference } from "./boxReference";

/**
 * What this ad is: a carousel the owner set (even with no cards yet), a video by its file, or an
 * image. Only an image is redrawn: Blot draws no carousel cards and no video.
 */
export async function resolveAdMediaType(supabase, userId, box) {
  if (box?.media_type === "carousel") return "carousel";
  if (!box?.asset_id) return "image";
  const { data: asset } = await supabase.from("assets").select("mime_type").eq("id", box.asset_id).eq("user_id", userId).maybeSingle();
  return (asset?.mime_type || "").startsWith("video/") ? "video" : "image";
}

/**
 * The words the new picture carries, by what the owner chose, said to the writer before it writes
 * the prompt. Pure.
 * ⚠️ BEFORE THE WRITER, NOT AFTER (owner call 2026-11-19). Code set the chosen words over a layout
 * after the writer had finished; the image model draws the words the prompt quotes, so a choice
 * made afterwards never reached the picture. `words` is what the look checks the new ad against;
 * `rewrite` means the writer writes new ones.
 */
export function wordsChoice({ overlayMode = "keep", overlayText = null, current = null }) {
  const explicit = typeof overlayText === "string" && overlayText.trim() ? overlayText.trim() : null;
  if (overlayMode === "none") return { ask: "The new picture carries no words at all.", words: "", rewrite: false };
  if (explicit) return { ask: `The words on the new picture are exactly: "${explicit}".`, words: explicit, rewrite: false };
  if (overlayMode === "keep" && current) return { ask: null, words: current, rewrite: false };
  return { ask: null, words: null, rewrite: true };
}

/**
 * `save` is where the drawn picture goes (the assets library); a trial run passes its own.
 * @returns {Promise<{ copyResult: { values: object }|null, mediaResult: object|null, faults: string[] }>}
 */
export async function regenerateV2({ supabase, userId, plan, box, creatives = [], ctx = null, fields = [], redrawPicture = false, ownerAsked = null, overlayMode: askedOverlay = "keep", overlayText = null, newAngle = false, referenceUrl = null, replicateExactly = false, ownAdUrl = null, save = saveImageToAssets }) {
  // A new argument brings its own words: the old ones argued the old thing (owner call 2026-10-02).
  const overlayMode = newAngle && askedOverlay === "keep" ? "new" : askedOverlay;
  const brandKit = ctx?.brandKit || await buildBrandKit(supabase, userId);
  const product = getPlanProductForCreative(plan?.plan_data);
  const research = readResearch(ctx?.conversation, { productId: product?.id || null })
    || await buildAdProfile({ supabase, userId, brandKit, productId: product?.id || null });
  const copy = { headline: currentCopyValue(box, "headline"), primary_text: currentCopyValue(box, "primary_text"), description: currentCopyValue(box, "description") };
  const current = box?.overlay?.text ?? box?.angle?.hook ?? null;
  const meter = (kind) => meterFor({ userId, supabase, emitSSE: ctx?.emitSSE }, kind);
  if (ownAdUrl) return ownAdRedo({ supabase, userId, plan, box, creatives, research, copy, current, fields, ownerAsked, newAngle, ownAdUrl, meter, save });
  // The ad dragged in now wins over the one the box was built from.
  const given = referenceUrl ? { url: referenceUrl, mode: replicateExactly ? "exact" : "like" } : await boxReference(supabase, userId, box);
  const reference = redrawPicture ? await readBoxReference(given, { meter: meter("creative") }) : null;

  const chosen = wordsChoice({ overlayMode, overlayText, current });
  const { idea, faults } = await reviseAd({
    research, box, copy, words: current,
    parts: [...(newAngle ? ["angle"] : []), ...(redrawPicture ? ["picture"] : []), ...(redrawPicture && chosen.rewrite ? ["words"] : []), ...fields],
    ownerAsked: redrawPicture ? [ownerAsked, chosen.ask].filter(Boolean).join(" ") || null : ownerAsked,
    otherAds: otherAdLines(creatives, box?.ad_index), meter: meter("creative"), reference,
    deadline: writerDeadline(ctx, { drawing: redrawPicture }),
  });
  const ad = await ideaToAd(idea);
  const values = Object.fromEntries(fields.map((f) => [f, f === "cta" ? ad.cta : idea[f]]).filter(([, v]) => v != null));
  if (!redrawPicture) return { copyResult: fields.length ? { values } : null, mediaResult: null, faults };

  const providedId = box?.provided_image?.asset_id || null;
  // A photo to build around is the product; the owner's own finished ad is never a product photo.
  const mode = resolveBoxMode(box, providedId ? await resolveAssetUrls(supabase, userId, [providedId]) : {});
  const seedUrls = mode.mode === "seed" ? mode.seedUrls || [] : [];
  const productUrls = [...seedUrls, product?.image_url].filter(Boolean).slice(0, 1);
  const hook = chosen.words ?? ad.hook;
  const logoUrl = await resolveBrandLogoUrl(supabase, userId).catch(() => null);
  const out = await renderV2Creative({
    ad: { ...ad, hook }, brandName: brandKit?.business_name || null, logoUrl, productUrls,
    reference: reference && { url: reference.url, mode: reference.mode }, research,
    ctx: { ...(ctx || {}), userId, supabase }, aspectRatio: "4:5", meter: meter("image"), budgetMs: chatRenderBudget(ctx),
  });
  if (!out.imageResult?.ok || !out.imageResult.url) {
    return { copyResult: fields.length ? { values } : null, mediaResult: { error: out.imageResult?.error || "image_generation_failed", message: "The image didn't come back this time, so nothing changed. Try again." }, faults };
  }
  // ⚠️ NOT "lifestyle": Blot's own ads filed as lifestyle photos were fed back as brand material.
  const saved = await save({
    imageUrl: out.imageResult.url, fileName: `regen-${String(plan?.id || "").slice(0, 8)}-ad${box?.ad_index}`,
    userId, supabase, category: "general", sourceUrl: out.imageResult.url, generationPrompt: out.instruction || null,
  });
  if (!saved?.success || !saved?.data?.id) {
    return { copyResult: fields.length ? { values } : null, mediaResult: { error: "asset_save_failed", message: "The new image couldn't be saved. Try again." }, faults };
  }
  return {
    copyResult: fields.length ? { values } : null,
    mediaResult: {
      mediaType: "image", assetId: saved.data.id, previewUrl: saved.data.url || null,
      overlay: hook ? { text: hook, callouts: [], reassurance: null } : null,
      // The picture the new image was drawn from, written with it on approval, so the next
      // regenerate starts from this picture and not the one it replaced (live test 2026-10-02).
      angle: { ...(box?.angle || {}), ...(newAngle && { label: idea.argument, buyer_reason: idea.why || null }), hook: hook || null, design: ad.design },
      words_carried: hook || null, reference_used: Boolean(reference), still_off: out.still || [], direction_used: ownerAsked || null,
    },
    faults,
  };
}

/**
 * Their own finished ad as this ad's picture (owner call 2026-10-03): nothing is drawn. The writer
 * runs only for the copy parts asked for, or a new argument, and knows the picture is theirs.
 */
async function ownAdRedo({ supabase, userId, plan, box, creatives, research, copy, current, fields, ownerAsked, newAngle, ownAdUrl, meter, save }) {
  const parts = [...(newAngle ? ["angle"] : []), ...fields];
  const written = parts.length
    ? await reviseAd({
      research, box, copy, words: current, parts, otherAds: otherAdLines(creatives, box?.ad_index), meter: meter("creative"),
      ownerAsked: [ownerAsked, "The picture is their own finished ad, used as it is."].filter(Boolean).join(" "),
    })
    : { idea: null, faults: [] };
  const ad = written.idea ? await ideaToAd(written.idea) : null;
  const values = ad ? Object.fromEntries(fields.map((f) => [f, f === "cta" ? ad.cta : written.idea[f]]).filter(([, v]) => v != null)) : {};
  const saved = await save({
    imageUrl: ownAdUrl, fileName: `own-ad-${String(plan?.id || "").slice(0, 8)}-ad${box?.ad_index}`,
    userId, supabase, category: "general", sourceUrl: ownAdUrl, generationPrompt: null,
  });
  const copyResult = fields.length ? { values } : null;
  if (!saved?.success || !saved?.data?.id) return { copyResult, mediaResult: { error: "asset_save_failed", message: "Their ad couldn't be saved. Try again." }, faults: written.faults };
  const design = { format: box?.angle?.design?.format || null, picture: "The owner's own finished ad, used as it is." };
  return {
    copyResult,
    mediaResult: {
      mediaType: "image", assetId: saved.data.id, previewUrl: saved.data.url || null, overlay: null,
      angle: { ...(box?.angle || {}), ...(newAngle && written.idea && { label: written.idea.argument, buyer_reason: written.idea.why || null }), hook: null, design },
      words_carried: null, reference_used: false, own_ad: true, direction_used: ownerAsked || null, still_off: [],
    },
    faults: written.faults,
  };
}
