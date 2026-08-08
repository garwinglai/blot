"use client";

import { AdPreview } from "../shared";
import CreativePreviewThumbnail from "./CreativePreviewThumbnail";

// The 48px table thumbnail. Hover reveals the expand icon; clicking opens the
// full ad in a modal.
export default function CreativePreview({ creative }) {
  return (
    <AdPreview creative={creative} className="rounded">
      <CreativePreviewThumbnail url={creative?.thumbnailUrl || creative?.imageUrl} />
    </AdPreview>
  );
}
