"use client";

import { useCallback, useMemo, useState } from "react";
import { mutate as globalMutate } from "swr";
import { useAssets } from "@/hooks/brand";
import FieldShell from "./FieldShell";
import { SelectDrawer, ReadOnlyValue } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";

const OPTIONS = [
  {
    value: "image",
    label: "Single image",
    description: "One picture. The format Meta delivers most cheaply, and the one a scroll-stopper has to earn its attention in.",
  },
  {
    value: "carousel",
    label: "Carousel",
    description: "Two to ten cards people swipe through, each with its own image and headline. Good for several products, or one argument told in steps.",
  },
  // ⚠️ LISTED BUT NOT PICKABLE, AND THAT IS NOT THE SAME AS MISSING. Blot already
  // ships video ads — a creative becomes one when a video asset is bound to it,
  // which is why `current === "video"` has its own locked branch above. What is
  // not built is choosing video HERE and having Blot produce the clip. Leaving
  // the row out entirely sent people hunting for a format Meta obviously has.
  {
    value: "video",
    label: "Video",
    badge: "Coming soon",
    disabled: true,
    description: "Blot will generate the clip. For now, bind a video asset to this ad and it runs as a video.",
  },
];

/**
 * Creative format toggle. Flips media_type between a single image and a
 * carousel. Switching to carousel seeds card 1 from the current image (when one
 * is set) so the user never loses the asset they already picked; CarouselCardsField
 * takes over from there.
 *
 * VIDEO is asset-determined, not user-chosen: a creative is a video when its
 * bound asset is a video file (the push path keys off the asset mime, not the
 * media_type column — see bridgeToExperiments). So when the bound asset is a
 * video we show a locked "Video" format and skip the toggle — you change the
 * format by swapping the asset, not by picking it here. That also matches how a
 * chat drop-in arrives (media_type stays "image" but the asset is a clip).
 *
 * PATCHes directly (like the field savers) so it bypasses the hook's ROW_KEYS
 * guard — the server route accepts media_type/cards via WRITABLE_ROW_KEYS.
 */
export default function MediaTypeField({ planId, adIndex, creative, onSaved, onPreviewChange, onBusyChange }) {
  const [busy, setBusy] = useState(false);
  // Optimistic target: highlight the clicked pill the instant it's clicked,
  // before the PATCH round-trip lands. Reconciles to the saved value on finish.
  const [pending, setPending] = useState(null);

  const { rawAssets } = useAssets();
  const boundIsVideo = useMemo(() => {
    const id = creative?.asset_id;
    if (!id) return false;
    const a = (rawAssets || []).find((x) => x.id === id);
    return (a?.mime_type || "").startsWith("video/");
  }, [rawAssets, creative?.asset_id]);

  const actual =
    creative?.media_type === "carousel" ? "carousel" : boundIsVideo ? "video" : "image";
  const current = pending ?? actual;

  const patch = useCallback(
    async (rowKey, value) => {
      const res = await fetch(`/api/cohort-drafts/${planId}/rows/${adIndex}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row_key: rowKey, value }),
      });
      if (!res.ok) throw new Error(`PATCH ${rowKey} failed`);
      const { draft } = await res.json();
      if (typeof planId === "string") {
        globalMutate(["cohort-draft", planId], { draft }, { revalidate: false });
      }
      onSaved?.(draft);
    },
    [planId, adIndex, onSaved],
  );

  const select = useCallback(
    async (next) => {
      if (next === current || busy) return;
      setBusy(true);
      setPending(next); // toggle highlights immediately
      onBusyChange?.(true); // parent shows a skeleton in the field area while we save
      try {
        // Seed card 1 from the current single image so switching format never
        // drops the asset the user already chose.
        if (next === "carousel" && creative?.asset_id && (creative?.cards || []).length === 0) {
          await patch("cards", [{ asset_id: creative.asset_id }]);
        }
        await patch("media_type", next);
        onPreviewChange?.("media_type", next);
      } catch {
        // Stay put on failure; the next click retries. Copy-field savers own the
        // loud inline error surface — a format toggle failing silently is fine.
        setPending(null);
      } finally {
        setBusy(false);
        setPending(null); // saved value is now authoritative
        onBusyChange?.(false);
      }
    },
    [current, busy, creative, patch, onPreviewChange, onBusyChange],
  );

  // Video: locked. The format follows the asset, so there is nothing to choose —
  // say so plainly (fix the label, not the tooltip) and point at the asset field.
  if (current === "video") {
    return (
      <FieldShell
        label="Format"
        as="div"
        info="A creative is a video when the asset bound to it is a video file — the push keys off the asset, not this field. So the way to change the format is to swap the asset below, not to pick a different format here."
      >
        <ReadOnlyValue>Video, set by the asset below</ReadOnlyValue>
      </FieldShell>
    );
  }

  return (
    <FieldShell
      label="Format"
      as="div"
      saving={busy}
      info="How the ad is laid out. Switching to a carousel keeps the image you already chose as its first card, so nothing is lost."
    >
      <SelectDrawer
        title="Format"
        description="How this ad is laid out. Switching to a carousel carries your current image over as card 1, so you never lose the asset you already picked."
        value={current}
        options={OPTIONS}
        disabled={busy}
        onChange={select}
      />
    </FieldShell>
  );
}
