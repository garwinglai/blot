"use client";

import { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { useAssets } from "@/hooks/brand";
import { isRowFilled } from "@/lib/ads/cohortDraft/cohortDraftShape";
import {
  FeedAdPreview,
  StoriesAdPreview,
  ReelsAdPreview,
} from "../PlacementPreviews";
import CreativeEditableFields from "../CreativeEditableFields";

/**
 * Right pane of the staged view: placement preview (top) + editable form
 * fields (bottom). Chat is the advisor; this form is the editor.
 *
 * The preview keeps the same check-only label pointers as before — they
 * mirror filled-state for at-a-glance progress. The editable form below
 * lets the user type directly, with per-field debounced PATCH and dirty
 * tracking that prevents runBatch's stream from overwriting in-progress
 * keystrokes.
 */

const PLACEMENT_TABS = [
  { id: "feed", label: "Feed" },
  { id: "stories", label: "Stories" },
  { id: "reels", label: "Reels" },
];

const LABEL_ROWS = [
  { key: "angle", label: "Angle" },
  { key: "hook", label: "Hook" },
  { key: "asset", label: "Asset" },
  { key: "cta", label: "CTA" },
  { key: "copy", label: "Copy" },
];

export default function CreativePreviewArea({ creative, brand, products, planId }) {
  const [activeTab, setActiveTab] = useState("feed");
  const { assets } = useAssets();

  const asset = creative?.asset_id
    ? (assets || []).find((a) => a.id === creative.asset_id) || null
    : null;
  const assetForPreview = asset
    ? { url: asset.url, mime_type: asset.mime_type || "image/jpeg" }
    : null;

  const previewCopy = {
    primary_text: firstVariantText(creative?.copy?.primary_texts),
    headline: firstVariantText(creative?.copy?.headlines),
    description: firstVariantText(creative?.copy?.descriptions),
  };

  const previewBrand = {
    name: brand?.business_name || products?.[0]?.name?.split(" ")[0] || "Your Brand",
    avatar_url: brand?.avatar_url || null,
    domain: brand?.domain || null,
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Tab strip */}
      <div className="shrink-0 px-4 pt-3 pb-2 border-b border-slate/10 flex items-center gap-1">
        {PLACEMENT_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
              activeTab === t.id
                ? "bg-plum text-white border-plum"
                : "bg-white text-ink border-slate/25 hover:border-slate"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Preview + pointer labels */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="max-w-2xl mx-auto flex items-start gap-6">
          <div className="shrink-0">
            {activeTab === "feed" && (
              <FeedAdPreview
                asset={assetForPreview}
                brand={previewBrand}
                copy={previewCopy}
                cta={creative?.cta || null}
                aspectRatio="1/1"
                width={280}
              />
            )}
            {activeTab === "stories" && (
              <StoriesAdPreview
                asset={assetForPreview}
                brand={previewBrand}
                copy={previewCopy}
                cta={creative?.cta || null}
                width={180}
              />
            )}
            {activeTab === "reels" && (
              <ReelsAdPreview
                asset={assetForPreview}
                brand={previewBrand}
                copy={previewCopy}
                cta={creative?.cta || null}
                width={180}
              />
            )}
          </div>

          {/* Label pointers — check-only status, no values */}
          <ul className="flex-1 min-w-0 space-y-2.5 pt-1">
            {LABEL_ROWS.map((row) => {
              const filled = creative ? isRowFilled(creative, row.key) : false;
              return (
                <li
                  key={row.key}
                  className="flex items-center gap-2 text-[12px] text-slate/80"
                >
                  {filled ? (
                    <span className="shrink-0 w-4 h-4 rounded-full bg-emerald-600 flex items-center justify-center">
                      <CheckIcon className="w-2.5 h-2.5 text-white" strokeWidth={3} />
                    </span>
                  ) : (
                    <span className="shrink-0 w-4 h-4 rounded-full border border-slate/25" />
                  )}
                  <span className={filled ? "text-ink" : "text-slate/55"}>
                    {row.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Editable form — Phase 3 of the rebuild. Per-field debounced
            PATCH + dirty tracking; chat advises but does not directly
            write to fields here. */}
        <div className="max-w-2xl mx-auto">
          <CreativeEditableFields creative={creative} planId={planId} />
        </div>
      </div>
    </div>
  );
}

function firstVariantText(arr) {
  if (!Array.isArray(arr)) return null;
  const found = arr.find((v) => v?.text && v.text.trim().length > 0);
  return found?.text || null;
}
