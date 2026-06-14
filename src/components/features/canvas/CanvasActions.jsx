"use client";

import { useState } from "react";
import { ArrowDownTrayIcon, FolderArrowDownIcon, CheckIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import { useAssets } from "@/hooks";

async function urlToFile(url, name) {
  const blob = await (await fetch(url)).blob();
  return new File([blob], name, { type: blob.type || "image/png" });
}

/** Save the current image to Assets, or download it — icon buttons w/ tooltips. */
export default function CanvasActions({ imageUrl }) {
  const { uploadFile } = useAssets();
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const file = await urlToFile(imageUrl, `canvas-${Date.now()}.png`);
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
    try {
      const blobUrl = URL.createObjectURL(await (await fetch(imageUrl)).blob());
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `canvas-${Date.now()}.png`;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(imageUrl, "_blank");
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
