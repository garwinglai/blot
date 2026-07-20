"use client";

import { CheckCircleIcon, PlayIcon } from "@heroicons/react/24/solid";

/**
 * One tile in the asset picker grid. Videos render the first frame via a muted
 * <video> with a play badge so they read as video at a glance; images render
 * their thumbnail with a full-size fallback.
 */
export default function AssetPickerTile({ asset, isSelected, onSelect }) {
  const isVideo = (asset.mime_type || "").startsWith("video/");

  return (
    <button
      type="button"
      onClick={() => onSelect(asset.id)}
      className={`group relative aspect-square rounded-md overflow-hidden border-2 bg-paper transition-colors ${
        isSelected ? "border-plum" : "border-slate/20 hover:border-slate/40"
      }`}
      title={asset.file_name}
    >
      {isVideo ? (
        // #t=0.1 makes the browser seek and paint the first frame. No poster:
        // videos have no thumbnail file, so thumb_url is the video URL itself
        // and a poster that fails to decode leaves the tile blank.
        <video
          src={`${asset.url}#t=0.1`}
          muted
          playsInline
          preload="metadata"
          className="w-full h-full object-cover"
        />
      ) : (
        <img
          src={asset.thumb_url || asset.url}
          alt=""
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          onError={(e) => {
            if (asset.url && e.currentTarget.src !== asset.url) e.currentTarget.src = asset.url;
          }}
        />
      )}

      {isVideo && (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex items-center justify-center w-8 h-8 rounded-full bg-coal/60 backdrop-blur-sm">
            <PlayIcon className="w-4 h-4 text-cream translate-x-px" />
          </span>
        </span>
      )}

      {isSelected && (
        <div className="absolute top-1 right-1 bg-card rounded-full">
          <CheckCircleIcon className="w-5 h-5 text-plum" />
        </div>
      )}
    </button>
  );
}
