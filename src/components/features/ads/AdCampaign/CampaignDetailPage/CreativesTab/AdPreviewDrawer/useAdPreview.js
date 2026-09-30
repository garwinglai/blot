"use client";

import { useAssets } from "@/hooks/brand";
import { useResolveAssetIds } from "@/hooks/brand/useResolveAssetIds";

/**
 * Everything the placement previews draw for one ad, read with the live
 * (unsaved) form values on top so the preview matches what is being typed.
 *
 * ⚠️ `isLoading` from useAssets is deliberately NOT read. SWR raises it only when
 * there is no cached data at all, and the workspace fetches the library on page
 * load, so it is false from the second render on and every ad whose asset row
 * had not been refetched previewed as an ad with NO asset (live 2026-09-10).
 * useResolveAssetIds asks whether the row exists instead. See its header.
 *
 * ⚠️ THE DESTINATION IS THE AD'S, NOT THE BRAND'S. Resolved the way LandingUrlField
 * and the Meta push do: the ad's override, then the plan's url, with `??` so a
 * deliberately cleared override stays cleared. The previews used to draw the
 * brand domain, so a wrong or missing link could never show up here.
 */
export function useAdPreview({ creative, liveOverlay = {}, planLandingUrl = null }) {
  const { rawAssets } = useAssets();
  const live = (key, fallback) => (key in liveOverlay ? liveOverlay[key] : fallback);
  const toMedia = (a) => (a ? { url: a.url, mime_type: a.mime_type || "" } : null);
  const byId = (id) => (id ? (rawAssets || []).find((a) => a.id === id) || null : null);

  const assetId = live("asset_id", creative?.asset_id || null);
  const asset = byId(assetId);
  const { resolving: mediaLoading, missing: mediaMissing } = useResolveAssetIds([assetId], rawAssets);

  const mediaType = live("media_type", creative?.media_type || "image");
  const cards = (live("cards", creative?.cards || []) || []).map((card) => ({
    ...card,
    asset: toMedia(byId(card?.asset_id)),
  }));
  const { resolving: cardsLoading } = useResolveAssetIds(cards.map((c) => c?.asset_id), rawAssets);

  return {
    assetId,
    asset,
    media: toMedia(asset),
    mediaLoading,
    mediaMissing,
    isCarousel: mediaType === "carousel",
    cards,
    cardsLoading,
    copy: {
      primary_text: live("primary_text", firstVariantText(creative?.copy?.primary_texts)),
      headline: live("headline", firstVariantText(creative?.copy?.headlines)),
      description: live("description", firstVariantText(creative?.copy?.descriptions)),
    },
    cta: live("cta", creative?.cta || null),
    destination: live("landing_url", creative?.landing_url ?? planLandingUrl ?? ""),
  };
}

function firstVariantText(arr) {
  if (!Array.isArray(arr)) return null;
  const found = arr.find((v) => v?.text && v.text.trim().length > 0);
  return found?.text || null;
}
