"use client";

import GeneratedVideoCard from "./GeneratedVideoCard";

/**
 * Render the array of generated_videos envelope entries on a message.
 * Filters out malformed entries so one bad entry doesn't break the row.
 */
export default function GeneratedVideoList({ entries, messageId, onSaved }) {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const good = entries.filter((e) => e && e.id && e.url);
  if (good.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-3 mt-2">
      {good.map((entry) => (
        <GeneratedVideoCard key={entry.id} entry={entry} messageId={messageId} onSaved={onSaved} />
      ))}
    </div>
  );
}
