"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { PageTransition, ErrorMessage, WarningMessage } from "@/components/ui";
import { CenteredLayout } from "@/components/layout";
import { useAdGenerator, useAssets } from "@/hooks";
import AdPromptInput from "./AdPromptInput";
import GenerationProgress from "./GenerationProgress";
import AdPreview from "../AdPreview";
import AdEditor from "../AdEditor";

/**
 * Main page for AI ad generation
 * Flow: Generate → Preview → Next → Editor (with localized AI editing)
 */
export default function GeneratorPage() {
  const [isEditing, setIsEditing] = useState(false);

  const {
    typewriterText,
    isTypewriting,
    isEnhancing,
    isGenerating,
    isDecomposing,
    isLoading,
    generatedAd,
    layers,
    error,
    warning,
    clearWarning,
    enhancePrompt,
    generate,
    prepareEditor,
    regenerate,
    reset,
  } = useAdGenerator();

  // Get assets for @ mentions
  const { assets } = useAssets();

  // Handle "Next" button - prepare editor with base layer + text
  const handleNext = async () => {
    if (!generatedAd) return;

    const result = await prepareEditor(generatedAd.id);
    if (result) {
      setIsEditing(true);
    }
  };

  // Handle going back from editor to preview
  const handleBackToPreview = () => setIsEditing(false);

  // Handle starting over with new prompt
  const handleNewAd = () => {
    reset();
    setIsEditing(false);
  };

  // Show centered input view when no ad generated yet
  if (!generatedAd && !isLoading) {
    return (
      <PageTransition>
        <CenteredLayout>
          <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
            <div className="w-full max-w-2xl">
              {/* Title */}
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="text-center mb-12"
              >
                <h1 className="text-4xl font-light text-ink mb-3">
                  What should we create?
                </h1>
                <p className="text-lg text-slate">
                  Describe your ad and let Blot bring it to life
                </p>
              </motion.div>

              {/* Input */}
              <AdPromptInput
                onGenerate={generate}
                onEnhance={enhancePrompt}
                assets={assets}
                isGenerating={isGenerating}
                isEnhancing={isEnhancing}
                typewriterText={typewriterText}
                isTypewriting={isTypewriting}
                placeholder="Describe your ad..."
              />

              {/* Error Display */}
              {error && <ErrorMessage message={error} className="mt-4" />}
            </div>
          </div>
        </CenteredLayout>
      </PageTransition>
    );
  }

  // Loading state
  if (isLoading) {
    return (
      <PageTransition>
        <CenteredLayout>
          <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
            <div className="w-full max-w-2xl">
              <GenerationProgress
                isEnhancing={isEnhancing}
                isGenerating={isGenerating}
                isDecomposing={isDecomposing}
              />
            </div>
          </div>
        </CenteredLayout>
      </PageTransition>
    );
  }

  // Editor view
  if (generatedAd && isEditing) {
    return (
      <PageTransition>
        <div className="max-w-5xl mx-auto px-4 pt-24 pb-12">
          <AdEditor
            ad={generatedAd}
            layers={layers}
            onBack={handleBackToPreview}
          />
        </div>
      </PageTransition>
    );
  }

  // Preview view
  return (
    <PageTransition>
      <CenteredLayout>
        <div className="flex flex-col items-center justify-center min-h-[70vh] px-6">
          <div className="w-full max-w-2xl">
            <AdPreview
              ad={generatedAd}
              onRegenerate={regenerate}
              onNext={handleNext}
              onNewAd={handleNewAd}
              isDecomposing={isDecomposing}
            />

            {/* Error Display */}
            {error && <ErrorMessage message={error} className="mt-4" />}

            {/* Warning Display (non-critical issues) */}
            {warning && (
              <WarningMessage
                message={warning}
                onDismiss={clearWarning}
                className="mt-4"
              />
            )}
          </div>
        </div>
      </CenteredLayout>
    </PageTransition>
  );
}
