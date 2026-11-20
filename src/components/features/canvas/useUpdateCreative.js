"use client";

import { useState } from "react";
import { useAssets } from "@/hooks";
import uploadEditedImage from "./uploadEditedImage";

/**
 * "Use this version": commit the edited picture back onto the creative it came
 * from, then close. Three homes, one flow:
 *   - proposalEdit: a suggestion on an approval card. Saved to the library with
 *     bind: false and handed back to the card; approving the card applies it.
 *   - adEdit: an ad in the Creatives editor. Saved as a NEW asset (the original
 *     stays) and the ad is pointed at it.
 *   - chatEdit: a chat creative card. The entry's bytes are swapped, and when
 *     the card asked for it the result also lands in the library.
 *
 * `flatten` returns the visible composite as a data URL; `image` is the active
 * entry (its prompt becomes the new asset's provenance).
 */
export default function useUpdateCreative({ chatEdit, adEdit, proposalEdit, image, source, flatten, setError, onClose }) {
  const { updateGeneratedImageUrl, saveGeneratedImage, refetch: refetchAssets } = useAssets();
  const [updating, setUpdating] = useState(false);

  const canUpdate = !!(
    ((chatEdit?.messageId && chatEdit?.entryId) ||
      (adEdit?.planId && Number.isInteger(adEdit?.adIndex)) ||
      (proposalEdit?.planId && proposalEdit?.messageId)) &&
    image
  );

  const update = async () => {
    if (!canUpdate || updating) return;
    setUpdating(true);
    try {
      const dataUrl = await flatten();
      if (!dataUrl) {
        setError("Couldn't read the edited image. Try a different image source.");
        return;
      }
      // Straight to storage: a full-size picture inside the request body is over
      // Vercel's 4.5 MB limit and the save came back 413.
      const stagedPath = await uploadEditedImage(dataUrl);

      // Proposal edit: the image is a suggestion on an approval card, not the
      // ad's image. Save it to the library (bind: false leaves the ad alone) and
      // hand it back to the card, which swaps it into the row the user is still
      // deciding on. Approving the card is what puts it on the ad.
      if (proposalEdit?.planId) {
        const r = await fetch(`/api/cohort-drafts/${proposalEdit.planId}/edit-image`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ad_index: proposalEdit.adIndex,
            staged_path: stagedPath,
            bind: false,
            edit_prompt: image?.prompt || null,
            source_asset_id: source.assetId || null,
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error || `Update failed (${r.status})`);
        await refetchAssets?.();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("blot:proposal-image-edited", {
            detail: {
              messageId: proposalEdit.messageId,
              changeIndex: proposalEdit.changeIndex,
              cardIndex: proposalEdit.cardIndex ?? null,
              assetId: d.asset?.id,
              url: d.asset?.url,
            },
          }));
        }
        onClose?.();
        return;
      }

      // Ad-image edit: save a NEW asset and point the ad at it (the original
      // asset stays in the library — no overwrite). Then refresh the assets
      // cache and fire an event so the Creatives editor re-renders with the new
      // image via its cohort-draft SWR.
      if (adEdit?.planId) {
        const r = await fetch(`/api/cohort-drafts/${adEdit.planId}/edit-image`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ad_index: adEdit.adIndex,
            // Carousel: rebind ONE card instead of the ad's single asset.
            ...(Number.isInteger(adEdit.cardIndex) ? { card_index: adEdit.cardIndex } : {}),
            staged_path: stagedPath,
            // Provenance for the new asset: the AI instruction that produced this
            // image (null for a pure crop / text overlay) and the asset it came
            // from, so the details panel can link back to the original.
            edit_prompt: image?.prompt || null,
            source_asset_id: source.assetId || null,
          }),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d?.error || `Update failed (${r.status})`);
        await refetchAssets?.();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("blot:ad-image-updated", {
            detail: { planId: adEdit.planId, adIndex: adEdit.adIndex, draft: d.draft },
          }));
        }
        onClose?.();
        return;
      }

      const res = await updateGeneratedImageUrl({
        message_id: chatEdit.messageId,
        entry_id: chatEdit.entryId,
        staged_path: stagedPath,
        // These are new pixels, so the entry's old prompt no longer explains
        // them. When the canvas edit carried an AI instruction, it becomes the
        // entry's prompt (the previous one is kept as edited_from_prompt).
        edit_prompt: image?.prompt || null,
      });
      // Opened from a chat creative card (saveToAssets): "Update creative" IS
      // the user's keep decision — they opened the canvas, did the work, and
      // committed it — so unlike a plain generation it does land a real,
      // referenceable asset in the library. update-generated swapped entry.url
      // to the edited bytes, so save-generated promotes that same image and
      // stamps saved_to_asset_id.
      if (chatEdit.saveToAssets && res?.url) {
        await saveGeneratedImage({
          message_id: chatEdit.messageId,
          entry_id: chatEdit.entryId,
          url: res.url,
          derivation_type: chatEdit.derivation_type,
          source_asset_id: chatEdit.source_asset_id || null,
          file_name: chatEdit.file_name || null,
          // These are NEW pixels. If the user saved the card BEFORE editing it,
          // the entry still carries that asset id and save-generated would hand
          // back the pre-edit asset, leaving the edit out of the library with no
          // way to save it. This tells the route to save a fresh asset (parented
          // to the old one) and re-point the entry at it.
          replace_saved: true,
        });
      }
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("blot:generation-complete"));
      }
      onClose?.();
    } catch (e) {
      setError(e?.message || "Couldn't update the creative.");
    } finally {
      setUpdating(false);
    }
  };

  return { canUpdate, updating, update };
}
