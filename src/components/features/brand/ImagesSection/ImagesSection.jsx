"use client";

import { useMemo } from "react";
import useSWR from "swr";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { ASSETS_KEY } from "@/hooks/brand/useAssets";
import { transformAssetForDisplay } from "@/lib/utils/assetTransforms";

/**
 * The pictures Blot found on the owner's own site.
 *
 * ⚠️ THIS EXISTS BECAUSE THEY USED TO BE INVISIBLE, AND BEFORE THAT DISCARDED. The
 * onboarding crawl has always collected every image on the site; until 2026-09-09 the
 * import classified them, streamed them to a frontend with no screen to receive them,
 * and dropped every one. They are saved to the asset library now — and an owner who is
 * never shown them has no way to know their library is not empty, which is most of the
 * value of having pulled them.
 *
 * ⚠️ READ-ONLY ON PURPOSE. Renaming, re-tagging and deleting all live in the Creatives
 * panel, which already does them properly. Rebuilding those controls here would be a
 * second place for the same job to drift.
 */

const fetchAssets = async () => {
  const res = await fetch("/api/assets");
  if (!res.ok) throw new Error("Failed to fetch assets");
  return (await res.json()).assets || [];
};

/**
 * How each category reads to an owner. The stored values are ours, not theirs, and
 * "screenshot" in particular means something specific here: for a software business it
 * IS the product shot, so it is labelled as the interface rather than as a leftover.
 */
const CATEGORY_LABEL = {
  product: "Product",
  screenshot: "Interface",
  lifestyle: "Lifestyle",
  people: "People",
  general: "Other",
};

export function ImagesSection({ compact = false }) {
  /**
   * ⚠️ NO DEDUPING WINDOW HERE, DELIBERATELY. The library's own hook caches for a minute,
   * and this view is read on the onboarding review SECONDS after the import wrote the
   * rows — inside exactly that window. Sharing the cached miss would show an empty grid
   * to the one person who most needs to see it worked. One extra request, once.
   */
  const { data, isLoading } = useSWR(ASSETS_KEY, fetchAssets, {
    revalidateOnFocus: false,
    dedupingInterval: 0,
  });

  const images = useMemo(() => {
    // The logo has its own section directly above this one, and videos are not what
    // a site crawl brings back. Everything else the crawl saved belongs here.
    const list = (data || []).map(transformAssetForDisplay);
    return list.filter((a) => !a.isLogo && !String(a.mimeType || "").startsWith("video/"));
  }, [data]);

  if (isLoading) {
    return (
      <div className="grid grid-cols-3 @min-[480px]:grid-cols-4 gap-2">
        {Array.from({ length: compact ? 6 : 8 }).map((_, i) => (
          <div key={i} className="aspect-square rounded-lg bg-slate/8 animate-pulse" />
        ))}
      </div>
    );
  }

  if (images.length === 0) {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-silver/30 px-4 py-3.5">
        <PhotoIcon className="w-5 h-5 text-slate/50 shrink-0 mt-0.5" />
        <div>
          <p className="text-sm text-ink">No images yet</p>
          <p className="text-xs text-slate mt-0.5">
            Blot saves what it finds on your site. Upload your own any time from Creatives.
          </p>
        </div>
      </div>
    );
  }

  const shown = compact ? images.slice(0, 8) : images;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 @min-[480px]:grid-cols-4 gap-2">
        {shown.map((img) => (
          <figure key={img.id} className="group relative">
            <div className="aspect-square rounded-lg overflow-hidden bg-slate/5 border border-silver/30">
              <img
                src={img.thumbUrl}
                alt={img.description || img.name || "Image from your website"}
                loading="lazy"
                className="w-full h-full object-cover"
              />
            </div>
            {img.assetCategory && CATEGORY_LABEL[img.assetCategory] && (
              <figcaption className="mt-1 text-[10px] uppercase tracking-wide text-slate/70">
                {CATEGORY_LABEL[img.assetCategory]}
              </figcaption>
            )}
          </figure>
        ))}
      </div>
      {compact && images.length > shown.length && (
        <p className="text-xs text-slate">
          {`and ${images.length - shown.length} more, all in Creatives`}
        </p>
      )}
    </div>
  );
}

export default ImagesSection;
