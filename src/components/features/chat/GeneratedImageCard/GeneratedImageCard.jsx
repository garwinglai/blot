"use client";

import { useState } from "react";
import { useAssets } from "@/hooks/brand";
import {
  derivationLabel,
  isEntrySaved,
  isUploadedEntry,
} from "@/lib/ai/shared/generatedImagesEnvelope";
import SavedIndicator from "./SavedIndicator";

/**
 * Render one entry from chat_messages.metadata.generated_images.
 *
 * Three visual states:
 *   - Unsaved (default): thumbnail + derivation label + "Save to library" button
 *   - Saving:            button shows spinner state
 *   - Saved / uploaded:  SavedIndicator badge replaces the button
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
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  // Image renders large by default; click to shrink, click again to expand.
  const [expanded, setExpanded] = useState(true);
  // Local override for the saved state — when the server returns success,
  // we flip this without waiting for a chat message refetch.
  const [localSavedAssetId, setLocalSavedAssetId] = useState(null);

  if (!entry?.id || !entry?.url) return null;

  const uploaded = isUploadedEntry(entry);
  const saved = isEntrySaved(entry) || Boolean(localSavedAssetId);

  async function handleSave() {
    if (busy || saved) return;
    setBusy(true);
    setErr(null);
    try {
      const asset = await saveGeneratedImage({
        message_id: messageId,
        entry_id: entry.id,
        url: entry.url,
        derivation_type: entry.derivation_type,
        source_asset_id: entry.source_asset_id || null,
        file_name: entry.file_name || null,
      });
      setLocalSavedAssetId(asset?.id || true);
      onSaved?.(asset);
    } catch (e) {
      setErr(e?.message || "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className={`border border-slate/15 rounded-xl overflow-hidden bg-white transition-[max-width] duration-200 ${
        expanded ? "max-w-[450px]" : "max-w-[260px]"
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-label={expanded ? "Shrink image" : "Enlarge image"}
        className="block w-full aspect-square bg-slate/5 cursor-zoom-in"
      >
        <img src={entry.url} alt={derivationLabel(entry.derivation_type)} className="w-full h-full object-contain" />
      </button>
      <div className="px-3 py-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate uppercase tracking-wide truncate">
          {derivationLabel(entry.derivation_type)}
        </p>
        {saved ? (
          <SavedIndicator variant={uploaded ? "uploaded" : "saved"} />
        ) : (
          <button
            type="button"
            onClick={handleSave}
            disabled={busy}
            className="text-[11px] font-medium text-plum hover:text-plum/80 disabled:text-slate disabled:cursor-wait"
          >
            {busy ? "Saving…" : "Save to library"}
          </button>
        )}
      </div>
      {err && (
        <p className="text-[10px] text-apricot px-3 pb-2">{err}</p>
      )}
    </div>
  );
}
