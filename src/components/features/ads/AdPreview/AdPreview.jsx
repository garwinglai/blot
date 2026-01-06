"use client";

import PreviewImage from "./PreviewImage";
import PreviewActions from "./PreviewActions";

/**
 * Full ad preview with image and actions
 * Simplified flow: Regenerate or Next → Editor
 */
export default function AdPreview({ ad, onRegenerate, onNext, onNewAd, isDecomposing }) {
  if (!ad) return null;

  return (
    <div className="space-y-4">
      {/* Image */}
      <PreviewImage src={ad.image_url} alt={ad.title || "Generated ad"} />

      {/* Original Prompt */}
      {ad.original_prompt && (
        <p className="text-sm text-slate italic">
          "{ad.original_prompt}"
        </p>
      )}

      {/* Actions */}
      <PreviewActions
        onRegenerate={onRegenerate}
        onNext={onNext}
        onNewAd={onNewAd}
        isDecomposing={isDecomposing}
      />
    </div>
  );
}
