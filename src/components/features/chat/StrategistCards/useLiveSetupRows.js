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

    // Product — only render when the server included one (i.e., the user
    // locked a product into working_draft.user_inputs.product_id_choice).
    // No live-refresh hook here: the product can only change by navigating
    // to the products panel and picking again, which triggers a new
    // assistant turn and re-renders the card with fresh server-side data.
    // Always first — product is the campaign's anchor.
    if (fallbackByKey.product) {
      const product = fallbackByKey.product;
      // Ensure panelData.searchQuery is set so opening the products panel
      // scopes the search to this product. The server-side payload now
      // includes searchQuery directly, but messages persisted before that
      // change won't have it — derive it from the row value (stripping the
      // truncation ellipsis) so older threads still prefill correctly.
      const needsDerivedQuery =
        !product.panelData?.searchQuery && typeof product.value === "string";
      const productRow = needsDerivedQuery
        ? {
            ...product,
            panelData: {
              ...(product.panelData || {}),
              searchQuery: product.value.replace(/…$/, "").trim(),
            },
          }
        : product;
      rows.push(productRow);
    }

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

    // Meta connection — always render. Connected → ad account name + id
    // (mode "change"). Not connected → "Connect Meta" CTA (mode "set").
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
    } else {
      rows.push({
        key: "meta_connection",
        label: "Meta",
        value: "Connect Meta to launch campaigns",
        panel: "settings",
        mode: "set",
      });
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

    // Pixel — three branches mirroring server-side buildIntroSetupCardPayload:
    //   1. Saved default exists → push live "change" row.
    //   2. No default but the server-side payload included a "set" fallback
    //      row (pixels available on the Meta account but no default chosen)
    //      → push the server fallback. The server has the pixels[] list and
    //      already counted them into the value string; client doesn't fetch
    //      pixels separately so we trust the snapshot.
    //   3. No default, no fallback "set" row → suppress entirely.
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
    if (livePixel) {
      rows.push(livePixel);
    } else if (fallbackByKey.pixel) {
      // Either "set" mode (pixels available, no default) or "no pixel yet"
      // (no pixels at all, no default). Either way, surface the server's
      // fallback row so the founder sees the pixel state alongside other
      // defaults.
      rows.push(fallbackByKey.pixel);
    }

    // Audience — only when a SAVED DEFAULT exists (mirrors region + pixel).
    // Having a customer list uploaded does NOT count as "default chosen"; the
    // user must explicitly save one in Defaults → Audience. Without that, the
    // recommendations card's no_audience SOFT row nudges them; the setup card
    // stays silent.
    const liveAudience = (() => {
      if (audience?.behavior !== "use_default" || !audience?.customer_list_id) return null;
      const choice = audience.customer_list_id;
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
      const isDeliverable = (l) => {
        if (!l?.state) return true;
        return l.state === "ready" || l.state === "loading";
      };
      const list = (lists || []).find((l) => l.id === choice);
      if (!list || !isDeliverable(list)) return null;
      const valueParts = [list.name || "(unnamed list)"];
      if (list.row_count != null) valueParts.push(`${list.row_count.toLocaleString()} rows`);
      return {
        key: "audience",
        label: "Audience",
        value: valueParts.join(" · "),
        panel: "defaults",
        panelData: { section: "audience" },
        mode: "change",
      };
    })();
    // Audience — three branches mirroring server-side buildIntroSetupCardPayload:
    //   1. Live saved default exists → push the "change" row computed above.
    //   2. No default but customer lists uploaded → push "Connect audience" CTA.
    //   3. No default, no lists → push "Add customer list" CTA so the audience
    //      row is always present alongside the other defaults.
    if (liveAudience) {
      rows.push(liveAudience);
    } else if ((lists || []).length > 0) {
      rows.push({
        key: "audience",
        label: "Audience",
        value: "Connect audience",
        panel: "defaults",
        panelData: { section: "audience" },
        mode: "set",
      });
    } else {
      rows.push(fallbackByKey.audience || {
        key: "audience",
        label: "Audience",
        value: "Add customer list",
        panel: "defaults",
        panelData: { section: "audience" },
        mode: "set",
      });
    }

    return rows.filter(Boolean);
  }, [
    brandKit?.business?.industry,
    brandKit?.business?.description,
    brandKit?.business?.target_audience,
    brandKit?.business?.source_url,
    brandKit?.brand_voice,
    business?.industry,
    business?.source_url,
    geo,
    pixel?.behavior,
    pixel?.id,
    audience?.behavior,
    audience?.customer_list_id,
    lists,
    integrations,
    fallbackRows,
  ]);
}
