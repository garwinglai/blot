"use client";

import { SparklesIcon } from "@heroicons/react/24/outline";
import PromptInput from "./PromptInput";
import ImageSizeSelector from "./ImageSizeSelector";
import BrandContextToggle from "./BrandContextToggle";
import GenerateButton from "./GenerateButton";
import AttachedAssets from "./AttachedAssets";

/**
 * Complete prompt input section with all controls
 */
export default function PromptSection({
  prompt,
  onPromptChange,
  imageSize,
  onImageSizeChange,
  useBrandContext,
  onBrandContextChange,
  attachedAssets = [],
  onAddAsset,
  onRemoveAsset,
  onEnhance,
  onGenerate,
  isEnhancing,
  isLoading,
}) {
  const canGenerate = prompt.trim().length >= 3 && !isLoading;
  const canEnhance = prompt.trim().length >= 3 && !isLoading && !isEnhancing;

  return (
    <div className="space-y-4">
      <PromptInput
        value={prompt}
        onChange={onPromptChange}
        disabled={isLoading}
      />

      {/* Enhance Button */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onEnhance}
          disabled={!canEnhance}
          className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-violet border border-violet/30 rounded-lg hover:bg-lavender/20 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <SparklesIcon className="w-4 h-4" />
          {isEnhancing ? "Enhancing..." : "Enhance with AI"}
        </button>
        <span className="text-xs text-slate/60">
          Optional: Improve your prompt with brand context
        </span>
      </div>

      {/* Attached Assets Row */}
      <AttachedAssets
        assets={attachedAssets}
        onAdd={onAddAsset}
        onRemove={onRemoveAsset}
        maxAssets={3}
        disabled={isLoading}
      />

      {/* Brand Context Toggle */}
      <BrandContextToggle
        checked={useBrandContext}
        onChange={onBrandContextChange}
        disabled={isLoading}
      />

      {/* Size Selector + Generate Button */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <ImageSizeSelector
          value={imageSize}
          onChange={onImageSizeChange}
          disabled={isLoading}
        />

        <GenerateButton
          onClick={onGenerate}
          disabled={!canGenerate}
          isLoading={isLoading}
        />
      </div>
    </div>
  );
}
