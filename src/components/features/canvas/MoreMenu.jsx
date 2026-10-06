"use client";

import { useState, useRef, useCallback } from "react";
import { EllipsisHorizontalIcon } from "@heroicons/react/24/outline";
import { useAssets, useClickOutside } from "@/hooks";

// Turn an image label into a safe file slug; fall back to a timestamp.
function fileSlug(name) {
  const slug = (name || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug || `canvas-${Date.now()}`;
}

const itemClass = "block w-full text-left px-2.5 py-1.5 text-[13px] text-ink rounded-md hover:bg-plum/10 transition-colors disabled:opacity-50";

/**
 * The quiet actions, out of the way of editing: take a copy (Download), keep it
 * in the library (Save), bring in another image, and the picture's size and
 * model for anyone who wants them. `resolveImage` returns the visible composite,
 * so what's saved is what's on screen.
 */
export default function MoreMenu({ image, resolveImage, onAddImage, disabled }) {
  const { uploadFile } = useAssets();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const ref = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useClickOutside(ref, close, open);

  const toBlob = async () => (await fetch((await resolveImage?.()) || image.url)).blob();
  const name = `${fileSlug(image?.label)}.png`;

  const download = async () => {
    close();
    try {
      const blobUrl = URL.createObjectURL(await toBlob());
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = name;
      a.click();
      URL.revokeObjectURL(blobUrl);
    } catch {
      window.open(image.url, "_blank");
    }
  };

  const save = async () => {
    try {
      const blob = await toBlob();
      await uploadFile(new File([blob], name, { type: blob.type || "image/png" }));
      setSaved(true);
      setTimeout(() => { setSaved(false); close(); }, 1200);
    } catch {
      // uploadFile surfaces hard failures itself
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="More"
        aria-expanded={open}
        className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors"
      >
        <EllipsisHorizontalIcon className="w-5 h-5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 z-40 w-56 p-1 bg-raised border border-slate/15 rounded-lg shadow-md">
          <button type="button" onClick={download} disabled={!image} className={itemClass}>Download</button>
          <button type="button" onClick={save} disabled={!image || saved} className={itemClass}>{saved ? "Saved to library" : "Save to library"}</button>
          <button type="button" onClick={() => { close(); onAddImage(); }} disabled={disabled} className={itemClass}>Add another image</button>
          {image && (
            <div className="mt-1 pt-1.5 pb-1 px-2.5 border-t border-slate/15 space-y-0.5 text-[12px] text-slate">
              <div className="flex justify-between gap-3"><span>Size</span><span className="tabular-nums">{image.width} × {image.height}</span></div>
              {image.model && <div className="flex justify-between gap-3"><span>Made with</span><span>{image.model}</span></div>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
