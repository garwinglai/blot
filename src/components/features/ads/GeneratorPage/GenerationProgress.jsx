"use client";

import { AnimatedDots } from "@/components/ui";

/**
 * Loading state during ad generation
 */
export default function GenerationProgress({ isEnhancing, isGenerating, isDecomposing }) {
  const message = isEnhancing
    ? "Enhancing your prompt..."
    : isGenerating
      ? "Generating your ad..."
      : isDecomposing
        ? "Preparing layers for editing..."
        : "Processing...";

  return (
    <div className="flex flex-col items-center justify-center py-16 gap-4">
      <div className="w-12 h-12 rounded-full bg-plum/10 flex items-center justify-center">
        <AnimatedDots />
      </div>
      <p className="text-slate text-sm">{message}</p>
    </div>
  );
}
