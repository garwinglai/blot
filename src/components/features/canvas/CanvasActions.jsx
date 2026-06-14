"use client";

import { useState } from "react";
import { ArrowDownTrayIcon, FolderArrowDownIcon, CheckIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import { useAssets } from "@/hooks";

async function urlToFile(url, name) {
  const blob = await (await fetch(url)).blob();
  return new File([blob], name, { type: blob.type || "image/png" });
}

// Turn an image label into a safe file slug; fall back to a timestamp.
function fileSlug(name) {
  const slug = (name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || `canvas-${Date.now()}`;
}

/**
 * Save the current image to Assets, or download it — icon buttons w/ tooltips.
 * When the canvas has live overlays, `resolveImage` flattens the composite so the
 * exported file matches what's on screen (text and shapes included).
 */
export default function CanvasActions({ imageUrl, name, hasEdits, resolveImage }) {
  const { uploadFile } = useAssets();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // The pixels to save/download — the flattened composite if there are overlays
  // or a crop, otherwise the flat base.
  const sourceUrl = async () => (hasEdits && resolveImage ? (await resolveImage()) || imageUrl : imageUrl);

  const save = async () => {
    setSaving(true);
    try {
      const file = await urlToFile(await sourceUrl(), `${fileSlug(name)}.png`);
      await uploadFile(file);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {
      // surfaced via uploadFile's own alert on hard failures
    } finally {
      setSaving(false);
    }
  };

  const download = async () => {
    const url = await sourceUrl();
    try {
      const blobUrl = URL.createObjectURL(await (await fetch(url)).blob());
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `${fileSlug(name)}.png`;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(url, "_blank");
    }
  };

  return (
    <div className="flex items-center gap-0.5">
      <Tooltip label={saved ? "Saved" : "Save"}>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          aria-label="Save to assets"
          className="p-1.5 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors disabled:opacity-50"
        >
          {saved ? <CheckIcon className="w-4 h-4 text-plum" /> : <FolderArrowDownIcon className="w-4 h-4" />}
        </button>
      </Tooltip>
      <Tooltip label="Download">
        <button
          type="button"
          onClick={download}
          aria-label="Download"
          className="p-1.5 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
        >
          <ArrowDownTrayIcon className="w-4 h-4" />
        </button>
      </Tooltip>
    </div>
  );
}
