"use client";

import { useMemo } from "react";
import { useBrandKit } from "@/hooks/brand";
import { useCampaignDefaults } from "@/hooks/settings";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { useIntegrations } from "@/hooks/integrations/useIntegrations";

/**
 * Build the setup card's rows from live client data so the card reflects
 * panel edits the moment they save (SWR mutate → card re-renders).
 *
 * Mirrors the server-side buildIntroSetupCardPayload formatting in
 * systemPrompt.js. When live data isn't loaded yet (first paint on a
 * fresh page), each row falls back to the corresponding entry in
 * `fallbackRows` (which comes from the persisted message metadata).
 *
 * Pixel name lookup intentionally skips useMetaPixels — that hook fires a
 * round-trip POST to Meta on every mount, which would be expensive for a
 * card that re-renders on every message. Instead, if the live pixel ID
 * matches the fallback row's ID (encoded in fallback.panelData or kept in
 * the value string), we reuse the fallback's name. If the user picks a
 * different pixel, we show "Pixel ····<last4>" until the next chat turn
 * reloads context with the new name.
 */
export function useLiveSetupRows(fallbackRows) {
  const { brandKit, business } = useBrandKit();
  const { geo, pixel, audience } = useCampaignDefaults();
  const { lists } = useCustomerLists();
  const { integrations } = useIntegrations();

  return useMemo(() => {
    const fallbackByKey = Object.fromEntries(
      (fallbackRows || []).map((r) => [r.key, r])
    );

    const rows = [];

    // Brand — industry + first two voice keywords, ~50 char cap.
    const liveBrand = (() => {
      const industry = business?.industry || brandKit?.business?.industry;
      const voiceVal = brandKit?.brand_voice;
      const description = brandKit?.business?.description;
      const targetAudience = brandKit?.business?.target_audience;
      if (!industry && !voiceVal && !description && !targetAudience) return null;
      const voice = Array.isArray(voiceVal) ? voiceVal.slice(0, 2).join(", ") : voiceVal;
      const parts = [industry, voice].filter(Boolean);
      const value = parts.length ? parts.join(" · ") : "Brand kit on file";
      return {
        key: "brand",
        label: "Brand",
        value: value.length > 70 ? `${value.slice(0, 68)}…` : value,
        panel: "brandkit",
        mode: "change",
      };
    })();
    rows.push(liveBrand || fallbackByKey.brand);

    // Meta connection — surface the ad account name + id when the Meta ad
    // account is connected. The recommendations card handles the
    // not-connected case. Without an ad_account_id we suppress entirely
    // (a Facebook user signed in without selecting an ad account is in an
    // intermediate state — connect-flow nudge belongs in recommendations).
    const liveMeta = (() => {
      const metaIntegration = (integrations || []).find(
        (i) => i.platform === "meta" && i.is_active && i.ad_account_id
      );
      if (!metaIntegration) return null;
      const adAccountId = metaIntegration.ad_account_id;
      const adAccountName = metaIntegration.metadata?.ad_account_name || null;
      const value = adAccountName
        ? `${adAccountName} · ${adAccountId}`
        : adAccountId;
      return {
        key: "meta_connection",
        label: "Meta",
        value,
        panel: "settings",
        mode: "change",
      };
    })();
    if (liveMeta) {
      rows.push(liveMeta);
    } else if (fallbackByKey.meta_connection) {
      rows.push(fallbackByKey.meta_connection);
    }

    // Region — only when saved default exists.
    const liveRegion = (() => {
      if (!geo || geo.behavior !== "use_default" || !geo.intent?.label) return null;
      return {
        key: "region",
        label: "Region",
        value: geo.intent.label,
        panel: "defaults",
        panelData: { section: "ad_region" },
        mode: "change",
      };
    })();
    rows.push(liveRegion || fallbackByKey.region);

    // Pixel — only when a SAVED DEFAULT exists. The default sits in
    // campaign_defaults.pixel ({ behavior: "use_default", id }). We do NOT
    // fall back to any pixel attached to the Meta ad account — having a
    // pixel attached doesn't mean the user chose it as their default. If
    // no default is saved, the recommendations card's pixel_id SOFT row
    // nudges them; the setup card stays silent on pixel.
    const livePixel = (() => {
      if (pixel?.behavior !== "use_default" || !pixel?.id) return null;
      const fallback = fallbackByKey.pixel;
      const value = fallback?.value || `Pixel ····${String(pixel.id).slice(-4)}`;
      return {
        key: "pixel",
        label: "Pixel",
        value,
        panel: "defaults",
        panelData: { section: "pixel" },
        mode: "change",
      };
    })();
    // No fallback push here — if the live default isn't usable, suppress
    // the row entirely (otherwise we'd surface a stale snapshot of a pixel
    // the user has since removed from defaults).
    if (livePixel) rows.push(livePixel);

    // Audience — show what Blot can find. Resolution mirrors the server-
    // side buildIntroSetupCardPayload:
    //   1. Explicit cold_prospecting choice → show
    //   2. Specific list picked + deliverable → show that list
    //   3. No choice but customer_lists has at least one deliverable
    //      audience → show the first one (so users see Blot found their
    //      uploaded CSV even before they've picked a default)
    //   4. Nothing → hide (SOFT no_audience handles the nudge)
    const liveAudience = (() => {
      const choice = audience?.customer_list_id;
      const isDeliverable = (l) => {
        // Treat unknown state as deliverable — pre-Meta-sync lists may not
        // carry a state field yet but the user uploaded them, which is the
        // signal that matters for the setup card surface.
        if (!l?.state) return true;
        return l.state === "ready" || l.state === "loading";
      };
      const rowFor = (l) => {
        const valueParts = [l.name || "(unnamed list)"];
        if (l.row_count != null) valueParts.push(`${l.row_count.toLocaleString()} rows`);
        return {
          key: "audience",
          label: "Audience",
          value: valueParts.join(" · "),
          panel: "defaults",
          panelData: { section: "audience" },
          mode: "change",
        };
      };
      if (choice === "cold_prospecting") {
        return {
          key: "audience",
          label: "Audience",
          value: "Cold prospecting only",
          panel: "defaults",
          panelData: { section: "audience" },
          mode: "change",
        };
      }
      if (choice) {
        const list = (lists || []).find((l) => l.id === choice);
        if (list && isDeliverable(list)) return rowFor(list);
        return null;
      }
      // No choice yet — fall back to first deliverable list.
      const list = (lists || []).find(isDeliverable);
      return list ? rowFor(list) : null;
    })();
    if (liveAudience) {
      rows.push(liveAudience);
    } else if (fallbackByKey.audience && fallbackByKey.audience.value !== "Cold prospecting only") {
      rows.push(fallbackByKey.audience);
    }

    return rows.filter(Boolean);
  }, [
    brandKit?.business?.industry,
    brandKit?.business?.description,
    brandKit?.business?.target_audience,
    brandKit?.brand_voice,
    business?.industry,
    geo,
    pixel?.behavior,
    pixel?.id,
    audience?.customer_list_id,
    lists,
    integrations,
    fallbackRows,
  ]);
}
