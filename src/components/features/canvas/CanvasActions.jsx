"use client";

import { useState } from "react";
import { ArrowDownTrayIcon, FolderArrowDownIcon, CheckIcon } from "@heroicons/react/24/outline";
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
 * Save the current image to Assets, or download it. When the canvas has live
 * overlays, `resolveImage` flattens the composite so the exported file matches
 * what's on screen (text and shapes included).
 *
 * These are the two ways to KEEP what you made, not tools for making it, so they
 * sit on the right with "Update creative" rather than in the slate tool row on
 * the left. They read left to right by how far the file travels: Download takes
 * a copy away, Save puts it in the library, Update creative commits it back to
 * the ad. Tinted plum keeps both below Update creative (solid plum) in weight.
 *
 * Plum, not apricot, despite apricot being the secondary accent — apricot is this
 * app's error/danger color (every ErrorMessage, invalid input, and the `danger`
 * Button variant), so it would make two safe actions read as destructive ones.
 *
 * Labelled, not icon-only: an icon that needs a tooltip to be understood is an
 * unlabelled button, and these two are the actions people come here to find.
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
    <div className="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onClick={download}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md bg-plum/10 text-plum hover:bg-plum/20 transition-colors"
      >
        <ArrowDownTrayIcon className="w-4 h-4" />
        Download
      </button>
      <button
        type="button"
        onClick={save}
        disabled={saving}
        // Confirmed save flips to solid plum for its two seconds — the tint
        // going full is the whole acknowledgement, so it can't be missed.
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[13px] font-medium rounded-md transition-colors disabled:opacity-50 disabled:cursor-wait ${
          saved ? "bg-plum text-on-plum" : "bg-plum/10 text-plum hover:bg-plum/20"
        }`}
      >
        {saved ? <CheckIcon className="w-4 h-4" /> : <FolderArrowDownIcon className="w-4 h-4" />}
        {saved ? "Saved" : "Save"}
      </button>
    </div>
  );
}
