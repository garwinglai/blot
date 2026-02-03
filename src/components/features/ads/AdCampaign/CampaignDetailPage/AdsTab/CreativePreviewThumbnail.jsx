"use client";

import { PhotoIcon } from "@heroicons/react/24/outline";

export default function CreativePreviewThumbnail({ url }) {
  if (url) {
    return (
      <img
        src={url}
        alt="Ad creative"
        className="w-12 h-12 object-cover rounded border border-slate/10"
      />
    );
  }
  return (
    <div className="w-12 h-12 bg-slate/10 rounded flex items-center justify-center">
      <PhotoIcon className="w-5 h-5 text-slate/40" />
    </div>
  );
}
