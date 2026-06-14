"use client";

import { CanvasStudio } from "@/components/features/canvas";

/**
 * Sidebar panel wrapper for the Canvas studio. Opens empty (pick/upload an
 * image) or seeded with an image via panelData.imageUrl — e.g. an "Edit in
 * Canvas" action from Assets calls openPanel("canvas", { imageUrl, assetId }).
 */
export default function CanvasPanel({ panelData }) {
  return <CanvasStudio seedImageUrl={panelData?.imageUrl} seedAssetId={panelData?.assetId} />;
}
