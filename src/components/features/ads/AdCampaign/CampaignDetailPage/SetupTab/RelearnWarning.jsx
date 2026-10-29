"use client";

import { liveEditNote } from "@/lib/ads/meta/relearnWarning";

/**
 * What a live change does on Meta, in one paragraph and one note (lib/ads/meta/relearnWarning).
 * Picked by what is being changed, with nothing read from Meta, so it shows instantly.
 *
 * @param {{ scope?: "ad"|"adset"|"campaign"|"budget" }} props
 */
export default function RelearnWarning({ scope = "adset" }) {
  const { text, note } = liveEditNote(scope);
  return (
    <div className="space-y-2 text-[13px] leading-relaxed">
      <p className="text-ink">{text}</p>
      <p className="text-slate">{note}</p>
    </div>
  );
}
