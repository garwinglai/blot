"use client";

import { useState } from "react";
import { ArrowsPointingInIcon, ArrowsPointingOutIcon } from "@heroicons/react/16/solid";
import { useAssets } from "@/hooks/brand";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import {
  derivationLabel,
  isEntrySaved,
  isUploadedEntry,
  getCreativeContext,
} from "@/lib/ai/shared/generatedImagesEnvelope";
import { commitCreativeWithVariants } from "@/hooks/cohort/commitCreativeWithVariants";
import { useIsUseCreativeSuperseded } from "./SupersededCreativesContext";
import SavedIndicator from "./SavedIndicator";

/**
 * Render one entry from chat_messages.metadata.generated_images.
 *
 * Three visual states:
 *   - Unsaved (default): thumbnail + derivation label + "Save to my creatives"
 *   - Saving:            button shows spinner state
 *   - Saved:             "View" opens the creative where it landed
 *   - Used / uploaded:   SavedIndicator badge replaces the button
 *
 * Save action calls useAssets.saveGeneratedImage which hits
 * /api/assets/save-generated; the server downloads the URL into Storage,
 * inserts an assets row, and updates the chat_messages envelope so
 * `entry.saved_to_asset_id` is populated. Subsequent renders skip the
 * save button via isEntrySaved.
 */
export default function GeneratedImageCard({
  entry,
  messageId,
  onSaved = null,        // optional callback: (asset) => void
}) {
  const { saveGeneratedImage } = useAssets();
  const { openCanvasModal, openPanel } = useWorkspace();
  // Which action is in flight: null | "save" | "use". Lets the two buttons
  // show independent busy labels while both stay disabled during a request.
  const [busyAction, setBusyAction] = useState(null);
  const [err, setErr] = useState(null);
  // Image renders LARGE by default (owner call 2026-10-10): the ad is what the owner
  // came for, and at the small size its words were too small to judge. Click to shrink,
  // click to enlarge again. The row wraps, so several ads still lay out.
  const [expanded, setExpanded] = useState(true);
  // Local override for the saved state — when the server returns success,
  // we flip this without waiting for a chat message refetch.
  const [localSavedAssetId, setLocalSavedAssetId] = useState(null);
  // Which outcome happened this session, so the badge reads correctly:
  // null | "saved" (library only) | "used" (committed into a cohort box).
  const [outcome, setOutcome] = useState(null);
  // The card takes the image's shape. A 4:5 or 16:9 creative in a square box
  // sat between dead bands, and the bands read as part of the ad. Generated
  // entries carry their pixel dimensions; uploads don't, so the <img> reports
  // its own natural size on load and the card re-shapes then.
  const [ratio, setRatio] = useState(
    entry?.width > 0 && entry?.height > 0 ? entry.width / entry.height : null,
  );
  const busy = busyAction !== null;

  // Above the early return, with the other hooks. A malformed entry used to bail
  // out before this ran, so that render called one fewer hook than a normal one
  // and React's hook slots shifted for the rest of the card's life. Reads a
  // context by id, so calling it for an entry we then discard is harmless.
  const useSuperseded = useIsUseCreativeSuperseded(entry?.id);

  if (!entry?.id || !entry?.url) return null;

  const uploaded = isUploadedEntry(entry);
  const saved = isEntrySaved(entry) || Boolean(localSavedAssetId);
  // Creative-phase images carry the angle + copy they were generated with.
  // When present, the card's primary action commits the whole ad box in one
  // click ("Use this creative") instead of just saving to the library.
  const creativeContext = getCreativeContext(entry);
  // Box index is 0-based; the user reads ads as 1-based ("Ad 1"). When the
  // target box is known, name it on the button so the user sees which ad the
  // creative fills. Null index (no open box) falls back to the plain label.
  const adNumber = Number.isInteger(creativeContext?.ad_index)
    ? creativeContext.ad_index + 1
    : null;

  // Square until the shape is known, then the real one. The longest side is
  // what's bounded, so a row of mixed shapes stays scannable and a tall ad
  // doesn't push the reply off screen. Portrait stops narrowing at a floor —
  // below that the action bar underneath has no room to lay itself out.
  const shape = ratio || 1;
  const longSide = expanded ? 450 : 260;
  const cardWidth =
    shape >= 1
      ? longSide
      : Math.max(expanded ? 260 : 200, Math.round(longSide * shape));

  // Uploads and older entries carry no dimensions, so read them off the
  // decoded image instead of leaving the card on its square placeholder.
  function handleImageLoad(e) {
    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
    if (w > 0 && h > 0) setRatio(w / h);
  }

  // Save the ephemeral generated image into the assets library. Returns the
  // saved asset row (with a stable id) — the bind needs that uuid.
  async function persistToAssets() {
    return saveGeneratedImage({
      message_id: messageId,
      entry_id: entry.id,
      url: entry.url,
      derivation_type: entry.derivation_type,
      source_asset_id: entry.source_asset_id || null,
      file_name: entry.file_name || null,
      // Carry the captured pixel dimensions so the asset records its native
      // resolution + aspect ratio.
      width: entry.width || null,
      height: entry.height || null,
    });
  }

  async function handleSave() {
    if (busy || saved) return;
    setBusyAction("save");
    setErr(null);
    try {
      const asset = await persistToAssets();
      setLocalSavedAssetId(asset?.id || true);
      setOutcome("saved");
      onSaved?.(asset);
    } catch (e) {
      setErr(e?.message || "Save failed");
    } finally {
      setBusyAction(null);
    }
  }

  // "Use this creative": save the image to assets (so it's a real, referenceable
  // asset_id AND surfaces in ChatImageRow), then bind that asset + the generated
  // copy/angle into a cohort box. One click → a filled ad in the creative tab.
  async function handleUseCreative() {
    if (busy || saved) return;
    setBusyAction("use");
    setErr(null);
    try {
      // Server saves the preview (1:1), generates the 4:5 + 9:16 variants, and
      // binds the whole set into the box in one call.
      const result = await commitCreativeWithVariants({
        messageId,
        entryId: entry.id,
        creativeContext,
      });
      const savedAssetId = result?.asset?.id || true;
      setLocalSavedAssetId(savedAssetId);
      setOutcome("used");
      onSaved?.(result?.asset || null);
      if (result?.warning) setErr(result.warning);
      // The ad now lives in the creative tab. Kick a chat turn so Blot picks
      // up the next stage — offer to tweak this ad, build the next one, or let
      // the user share their own. The BUILDING block in the creative-phase
      // prompt drives the fork; this just hands control back to Blot.
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("blot:auto-send", {
            detail: { text: "I added that creative to the campaign." },
          }),
        );
      }
    } catch (e) {
      setErr(e?.message || "Could not use this creative");
    } finally {
      setBusyAction(null);
    }
  }

  // Open this creative in the Canvas modal to resize / add text. The chatEdit
  // pointer lets the canvas commit the edited image back onto this same card via
  // its "Update creative" button (see CanvasStudio). saveToAssets tells the
  // canvas that, on this path, committing should ALSO promote the edited image
  // into the library — the fields below are what save-generated needs to do it.
  // That is deliberate and not the auto-save a plain generation lost: opening
  // the canvas, doing the work, and hitting Update IS the user keeping it.
  function handleEdit() {
    if (!messageId) return;
    openCanvasModal({
      imageUrl: entry.url,
      chatEdit: {
        messageId,
        entryId: entry.id,
        saveToAssets: true,
        derivation_type: entry.derivation_type,
        source_asset_id: entry.source_asset_id || null,
        file_name: entry.file_name || null,
      },
    });
  }

  // Which badge to show once saved. In-session we know exactly what happened
  // (outcome). On reload we only know the entry was saved, not whether it was
  // bound — fall back to the curate-flow assumption (creativeContext → used).
  const savedVariant = uploaded
    ? "uploaded"
    : outcome === "used"
      ? "used"
      : outcome === "saved"
        ? "saved"
        : creativeContext
          ? "used"
          : "saved";

  // The badge is the way back to wherever the image landed — so it has to
  // follow the badge's own label. "Added to ads" was opening the asset library,
  // which is the one place the image is NOT the point: it's an ad now, and the
  // ad is what the user wants to look at. The plan panel keys on the campaign,
  // not the plan, so resolve one from the plan id the creative carries.
  async function handleOpenTarget() {
    const planId = creativeContext?.plan_id;
    if (savedVariant !== "used" || !planId) {
      openPanel("assets");
      return;
    }
    try {
      const res = await fetch(`/api/plans/${encodeURIComponent(planId)}`);
      const { plan } = await res.json();
      const campaignId = plan?.campaign_entity_id || plan?.campaign_id;
      if (!campaignId) {
        openPanel("assets");
        return;
      }
      // Focus the ad this creative filled before the panel reads the URL.
      if (Number.isInteger(creativeContext.ad_index) && typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("ad", String(creativeContext.ad_index));
        window.history.replaceState(null, "", url.toString());
      }
      openPanel("plan", { campaignId });
      // The panel may already be mounted on this campaign, in which case its
      // step came from the URL at mount and won't re-read. Ask it to switch.
      window.dispatchEvent(
        new CustomEvent("blot:plan-step", { detail: { campaignId, step: "creative" } }),
      );
    } catch {
      openPanel("assets");
    }
  }

  return (
    <div
      className="border border-slate/15 rounded-xl overflow-hidden bg-card transition-[width] duration-200"
      style={{ width: cardWidth, maxWidth: "100%" }}
    >
      {/* The whole image is the toggle. The corner glyph is an affordance, not a
          second control — nothing here says the image is clickable otherwise, and
          a small default needs that hint more than a large one did. It's a span,
          not a button, so it can live inside the button without nesting one. */}
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-label={expanded ? "Shrink image" : "Enlarge image"}
        style={{ aspectRatio: shape }}
        className={`group relative block w-full bg-slate/5 ${
          expanded ? "cursor-zoom-out" : "cursor-zoom-in"
        }`}
      >
        <img
          src={entry.url}
          alt={derivationLabel(entry.derivation_type)}
          onLoad={handleImageLoad}
          className="w-full h-full object-contain"
        />
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 p-1.5 rounded-md bg-coal/55 text-cream opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity"
        >
          {expanded
            ? <ArrowsPointingInIcon className="w-3.5 h-3.5" />
            : <ArrowsPointingOutIcon className="w-3.5 h-3.5" />}
        </span>
      </button>
      {/* Action bar on a recessed paper surface. bg-paper sits one step below
          bg-card, so the bar reads as inset in BOTH themes — no hardcoded
          white that turns into a glaring block in dark mode. */}
      <div className="border-t border-slate/10 bg-paper">
        {creativeContext && !saved ? (
          // Curate flow: the user is never forced to commit. Save the image to
          // the library OR use it (which builds the full ad). Both paths stay
          // open, with the caption explaining what each does.
          <>
            <p className="px-3 pt-2.5 text-[11px] text-slate leading-snug">
              {useSuperseded
                ? "You made a newer version of this ad. Use that one — you can still save this image to your creatives or keep editing this one."
                : "Save the image to your creatives if you like it. Or click Use this creative and I'll generate the rest of the copy and build the full ad."}
            </p>
            {/* One WRAPPING row, not two nested fixed ones. The card is 260px
                collapsed and the commit pill grows with the ad number ("Use
                creative for Ad 6"), so three shrink-0 buttons on one line
                overflowed and got sliced off by the card's overflow-hidden.
                Wrapping lets the pill drop to its own line instead of vanishing;
                `mr-auto` keeps Edit left while the rest stay right-aligned. */}
            <div className="px-3 py-2.5 flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
              {/* Edit opens this image in the Canvas (resize, add text); the
                  canvas commits the result back onto this card. */}
              <button
                type="button"
                onClick={handleEdit}
                disabled={busy || !messageId}
                className="mr-auto shrink-0 text-[11px] font-medium text-slate hover:text-ink disabled:text-slate disabled:cursor-not-allowed"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={busy}
                className="shrink-0 text-[11px] font-medium text-plum hover:text-plum/80 disabled:text-slate disabled:cursor-wait"
              >
                {busyAction === "save" ? "Saving…" : "Save to my creatives"}
              </button>
              {/* Primary commit action — filled plum pill. cream-on-plum is a
                  fixed-contrast brand pairing that holds up on light + dark. */}
              <button
                type="button"
                onClick={handleUseCreative}
                disabled={busy || useSuperseded}
                title={useSuperseded ? "A newer version of this ad is available" : undefined}
                className={`shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-full bg-plum text-on-plum hover:bg-plum/90 disabled:opacity-60 ${
                  useSuperseded ? "disabled:cursor-not-allowed" : "disabled:cursor-wait"
                }`}
              >
                {busyAction === "use"
                  ? "Adding…"
                  : adNumber
                    ? `Use creative for Ad ${adNumber}`
                    : "Use this creative"}
              </button>
            </div>
          </>
        ) : (
          <div className="px-3 py-2.5 flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
            {/* Edit opens this image in the Canvas (resize, add text); the
                canvas commits the result back onto this card. */}
            <button
              type="button"
              onClick={handleEdit}
              disabled={!messageId}
              className="mr-auto shrink-0 text-[11px] font-medium text-slate hover:text-ink disabled:text-slate disabled:cursor-not-allowed"
            >
              Edit
            </button>
            {/* No derivation label ("GENERATED" / "EDITED"). It restated what the
                owner had just asked for, and it crowded a row that carries two real
                actions — Edit and the library. The alt text still carries it. */}
            {saved ? (
              savedVariant === "saved" ? (
                // The save button turns into the way back to it. Same slot, same
                // weight, so the row doesn't reshuffle the moment it's clicked.
                <button
                  type="button"
                  onClick={handleOpenTarget}
                  title="Open your creatives"
                  className="shrink-0 text-[11px] font-medium text-plum hover:text-plum/80"
                >
                  View
                </button>
              ) : (
                // "Used" and "uploaded" never came from this button, so the badge
                // still has to say what happened. It doubles as the way in — to
                // the AD when the creative was committed into one.
                <SavedIndicator variant={savedVariant} onClick={handleOpenTarget} />
              )
            ) : (
              <button
                type="button"
                onClick={handleSave}
                disabled={busy}
                className="shrink-0 text-[11px] font-medium text-plum hover:text-plum/80 disabled:text-slate disabled:cursor-wait"
              >
                {busyAction === "save" ? "Saving…" : "Save to my creatives"}
              </button>
            )}
          </div>
        )}
        {err && (
          <p className="text-[10px] text-apricot-deep px-3 pb-2.5 -mt-1">{err}</p>
        )}
      </div>
    </div>
  );
}
