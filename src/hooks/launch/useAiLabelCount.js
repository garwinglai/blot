"use client";

import { useMemo } from "react";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { useAssets } from "@/hooks/brand";
import { disclosureForCreative } from "@/lib/ads/creative/aiMediaDisclosure";

/**
 * How many of a plan's drafted ads need Meta's AI-media box ticked.
 *
 * ⚠️ Counts, not names. The ad names Ads Manager will show are decided at push
 * time (they carry the launch date), so before launch there is nothing to name.
 * The push result names them — see LaunchProgressModal/AiLabelStep.
 *
 * Provenance is a property of the FILE (assets.generation_prompt), which is why
 * this reads assets rather than how the ad was built. See aiMediaDisclosure.js.
 */
export function useAiLabelCount(planId) {
  const { draft } = useCohortDraft(planId);
  const { rawAssets } = useAssets();

  return useMemo(() => {
    const byId = Object.fromEntries((rawAssets || []).map((a) => [a.id, a]));
    const withMedia = (draft?.creatives || []).filter((c) => c?.asset_id || c?.cards?.length);
    const count = withMedia.filter((c) => disclosureForCreative(c, byId).discloses).length;
    return { count, total: withMedia.length };
  }, [draft, rawAssets]);
}
