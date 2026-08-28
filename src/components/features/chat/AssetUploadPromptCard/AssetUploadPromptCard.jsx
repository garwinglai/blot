"use client";

import { Button } from "@/components/ui/Button";

/**
 * AssetUploadPromptCard — emitted by Blot's request_asset_upload tool when
 * the agreed ad count exceeds the user's current asset coverage.
 *
 * V1: links the user to the Brand Kit / Assets panel where ProductImagePicker
 * already lives. Future iteration can embed an inline picker, but the
 * sidebar panel is the established upload surface and avoids two competing
 * upload UIs.
 */
export default function AssetUploadPromptCard({ pendingAction, appliedStatus, onPersistStatus }) {
  const payload = pendingAction?.payload || {};
  const { needed_count, aspect_ratios = [], reason } = payload;

  const isDone = appliedStatus === "applied";

  function openAssetsPanel() {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("panel", "assets");
    window.history.replaceState(null, "", url.toString());
    window.dispatchEvent(new CustomEvent("workspace:open-panel", { detail: { panel: "assets" } }));
    onPersistStatus?.({ status: "applied", appliedChanges: { opened: "assets_panel" } });
  }

  return (
    <div className="mt-3 p-3 rounded-lg border border-amber/30 bg-amber/10/60">
      <p className="text-[12px] font-semibold text-amber-deep">
        {isDone ? "Asset picker opened" : `Upload ${needed_count} more asset${needed_count === 1 ? "" : "s"}`}
      </p>
      {reason && <p className="text-[11px] text-amber-deep leading-snug mt-1">{reason}</p>}
      {aspect_ratios.length > 0 && (
        <p className="text-[10px] text-amber-deep/80 mt-1">
          Recommended aspect ratios: {aspect_ratios.join(", ")}
        </p>
      )}
      {!isDone && (
        <Button size="sm" className="mt-2" onClick={openAssetsPanel}>
          Open assets
        </Button>
      )}
    </div>
  );
}
