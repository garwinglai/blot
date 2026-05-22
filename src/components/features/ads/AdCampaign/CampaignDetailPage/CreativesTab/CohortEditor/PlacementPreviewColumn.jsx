"use client";

import { useState } from "react";
import { useAssets } from "@/hooks/brand";
import {
  FeedAdPreview,
  StoriesAdPreview,
  ReelsAdPreview,
} from "../PlacementPreviews";

/**
 * Right column: tabbed placement previews. Tabs:
 *   - Feed (1:1)  (also 4:5 option via aspect toggle)
 *   - Stories (9:16)
 *   - Reels (9:16)
 *
 * Pulls the chosen asset URL from useAssets (matches the cohort_id stored
 * on the creative). Falls back to PreviewEmptyState if no asset assigned.
 */
const TABS = [
  { id: "feed", label: "Feed" },
  { id: "stories", label: "Stories" },
  { id: "reels", label: "Reels" },
];

export default function PlacementPreviewColumn({ creative, brand, products, intent }) {
  const [activeTab, setActiveTab] = useState("feed");
  const [feedRatio, setFeedRatio] = useState("1/1");
  const { assets } = useAssets();

  // Find the linked asset (signed url + mime type) for this creative.
  const asset = creative?.asset_id
    ? (assets || []).find((a) => a.id === creative.asset_id) || null
    : null;

  // Adapt assets to placement preview shape (url + mime_type).
  const assetForPreview = asset
    ? { url: asset.url, mime_type: asset.mime_type || "image/jpeg" }
    : null;

  // Pick the first variant as the displayed primary text / headline.
  // Description is optional — same shape.
  const previewCopy = {
    primary_text: firstVariantText(creative?.copy?.primary_texts),
    headline: firstVariantText(creative?.copy?.headlines),
    description: firstVariantText(creative?.copy?.descriptions),
  };

  const cta = creative?.cta || null;
  const previewBrand = {
    name: brand?.business_name || products?.[0]?.name?.split(" ")[0] || "Your Brand",
    avatar_url: brand?.avatar_url || null,
    domain: brand?.domain || null,
  };

  return (
    <aside className="bg-paper/40 border-l border-slate/15 flex flex-col h-full overflow-hidden">
      <div className="px-3 pt-3 pb-2 border-b border-slate/10">
        <p className="text-[10px] text-slate/70 uppercase tracking-wide font-semibold mb-2">
          Placement preview
        </p>
        <div className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`flex-1 text-[11px] py-1 rounded-md border transition-colors ${
                activeTab === t.id
                  ? "bg-plum text-white border-plum"
                  : "bg-white text-ink border-slate/25 hover:border-slate"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {activeTab === "feed" && (
          <div className="mt-2 flex items-center gap-1">
            {["1/1", "4/5"].map((ar) => (
              <button
                key={ar}
                type="button"
                onClick={() => setFeedRatio(ar)}
                className={`text-[10px] px-2 py-0.5 rounded border ${
                  feedRatio === ar ? "border-plum text-plum bg-plum/10" : "border-slate/25 text-slate"
                }`}
              >
                {ar}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 flex items-start justify-center pt-6 pb-8 px-3 overflow-y-auto">
        {activeTab === "feed" && (
          <FeedAdPreview
            asset={assetForPreview}
            brand={previewBrand}
            copy={previewCopy}
            cta={cta}
            aspectRatio={feedRatio}
            width={260}
          />
        )}
        {activeTab === "stories" && (
          <StoriesAdPreview
            asset={assetForPreview}
            brand={previewBrand}
            copy={previewCopy}
            cta={cta}
            width={180}
          />
        )}
        {activeTab === "reels" && (
          <ReelsAdPreview
            asset={assetForPreview}
            brand={previewBrand}
            copy={previewCopy}
            cta={cta}
            width={180}
          />
        )}
      </div>
    </aside>
  );
}

function firstVariantText(arr) {
  if (!Array.isArray(arr)) return null;
  const found = arr.find((v) => v?.text && v.text.trim().length > 0);
  return found?.text || null;
}
