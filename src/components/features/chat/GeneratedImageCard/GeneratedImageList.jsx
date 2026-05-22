"use client";

import GeneratedImageCard from "./GeneratedImageCard";
import { validateGeneratedImages } from "@/lib/ai/shared/generatedImagesEnvelope";

/**
 * Render the array of generated_images envelope entries on a message.
 * Filters out malformed entries so a single bad entry doesn't break the
 * whole row. Defensive — the envelope is validated server-side too.
 */
export default function GeneratedImageList({ entries, messageId, onSaved }) {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const { valid: allValid } = validateGeneratedImages(entries);
  if (!allValid) {
    // Render only the entries that pass — never throw on bad data.
  }
  const good = entries.filter((e) => e && e.id && e.url);
  if (good.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-3 mt-2">
      {good.map((entry) => (
        <GeneratedImageCard
          key={entry.id}
          entry={entry}
          messageId={messageId}
          onSaved={onSaved}
        />
      ))}
    </div>
  );
}
