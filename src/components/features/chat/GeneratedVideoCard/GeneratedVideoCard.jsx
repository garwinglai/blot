"use client";

import { useState } from "react";
import { useAssets } from "@/hooks/brand";
import { isVideoEntrySaved } from "@/lib/ai/shared/generatedVideosEnvelope";
import SavedIndicator from "../GeneratedImageCard/SavedIndicator";

/**
 * Render one entry from chat_messages.metadata.generated_videos — a generated
 * reel clip. The video parallel of GeneratedImageCard.
 *
 * Save promotes the clip into the asset library (videos bucket) via
 * /api/assets/save-generated-video, then marks the envelope's saved_to_asset_id
 * so the badge replaces the button on later renders.
 */
export default function GeneratedVideoCard({ entry, messageId, onSaved = null }) {
  const { saveGeneratedVideo } = useAssets();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [localSavedAssetId, setLocalSavedAssetId] = useState(null);

  if (!entry?.id || !entry?.url) return null;

  const saved = isVideoEntrySaved(entry) || Boolean(localSavedAssetId);

  async function handleSave() {
    if (busy || saved) return;
    setBusy(true);
    setErr(null);
    try {
      const asset = await saveGeneratedVideo({
        message_id: messageId,
        entry_id: entry.id,
        url: entry.url,
        source_asset_id: entry.source_asset_id || null,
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
    <div className="border border-slate/15 rounded-xl overflow-hidden bg-white max-w-[260px]">
      {/*
        ⚠️ NO forced aspect ratio. This was aspect-[9/16] + object-contain, which
        showed a square clip inside tall black bars — and it read as the MODEL
        having letterboxed the video. It hadn't: the clip was a clean 960x960, the
        card was the wrong shape. A clip's ratio follows its source frame, so the
        box has to follow the clip. Capped so a tall 9:16 reel can't run away.
      */}
      <video
        src={entry.url}
        controls
        playsInline
        loop
        preload="metadata"
        className="block w-full max-h-[420px] bg-coal object-contain"
      />
      <div className="px-3 py-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-slate uppercase tracking-wide truncate">Reel</p>
        {saved ? (
          <SavedIndicator variant="saved" />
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
      {err && <p className="text-[10px] text-apricot px-3 pb-2">{err}</p>}
    </div>
  );
}
