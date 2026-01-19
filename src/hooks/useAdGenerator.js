"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { useBrandKit } from "./useBrandKit";

/**
 * Hook for managing ad generation state and actions
 * Simplified flow: Generate → Preview → Regenerate or Next → Auto-decompose → Editor
 */
export function useAdGenerator() {
  // Prompt state
  const [prompt, setPrompt] = useState("");
  const [imageSize, setImageSize] = useState("landscape");
  const [referenceImageUrls, setReferenceImageUrls] = useState([]);

  // Loading states
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDecomposing, setIsDecomposing] = useState(false);

  // Typewriter state for enhance animation
  const [typewriterText, setTypewriterText] = useState(null);
  const [isTypewriting, setIsTypewriting] = useState(false);

  // Ref to track mounted state and cleanup timeouts
  const isMountedRef = useRef(true);
  const typewriterTimeoutRef = useRef(null);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (typewriterTimeoutRef.current) {
        clearTimeout(typewriterTimeoutRef.current);
      }
    };
  }, []);

  // Result state
  const [generatedAd, setGeneratedAd] = useState(null);
  const [layers, setLayers] = useState(null);
  const [error, setError] = useState(null);
  const [warning, setWarning] = useState(null); // Non-critical issues

  // Get brand kit for context (always used internally)
  const { brandKit, loading: brandLoading } = useBrandKit();

  /**
   * Build brand context string from brand kit
   */
  const buildBrandContext = useCallback(() => {
    if (!brandKit) return null;

    const parts = [];

    if (brandKit.business?.business_name) {
      parts.push(`Brand: ${brandKit.business.business_name}`);
    }

    if (brandKit.colors?.length > 0) {
      const colorNames = brandKit.colors
        .map((c) => `${c.name || "Color"} (${c.hex})`)
        .join(", ");
      parts.push(`Colors: ${colorNames}`);
    }

    if (brandKit.voice?.length > 0) {
      const voiceDesc = brandKit.voice
        .map((v) => `${v.trait}: ${v.value}%`)
        .join(", ");
      parts.push(`Voice: ${voiceDesc}`);
    }

    return parts.length > 0 ? parts.join("\n") : null;
  }, [brandKit]);

  /**
   * Enhance the prompt with Claude and show typewriter effect
   * Returns the enhanced prompt and triggers typewriter animation
   */
  const enhancePrompt = useCallback(async (currentPrompt) => {
    if (!currentPrompt?.trim()) return null;

    setIsEnhancing(true);
    setError(null);

    try {
      const brandContext = buildBrandContext();

      const response = await fetch("/api/ads/enhance-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: currentPrompt, brandContext }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to enhance prompt");
      }

      // If enhanced prompt is different, trigger typewriter effect
      if (data.enhancedPrompt && data.enhancedPrompt !== currentPrompt) {
        // Clear current prompt and start typewriting the enhanced one
        setPrompt("");
        setTypewriterText(data.enhancedPrompt);
        setIsTypewriting(true);

        // Calculate duration based on text length
        const typewriterDuration = data.enhancedPrompt.length * 25 + 100;

        // Clear any existing timeout
        if (typewriterTimeoutRef.current) {
          clearTimeout(typewriterTimeoutRef.current);
        }

        // After typewriter completes, set the final value
        // Only update state if component is still mounted
        typewriterTimeoutRef.current = setTimeout(() => {
          if (isMountedRef.current) {
            setIsTypewriting(false);
            setTypewriterText(null);
            setPrompt(data.enhancedPrompt);
          }
        }, typewriterDuration);

        return data.enhancedPrompt;
      }

      return currentPrompt; // Already optimized
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setIsEnhancing(false);
    }
  }, [buildBrandContext]);

  /**
   * Generate the ad image
   * @param {Object} options - Generation options
   * @param {string} options.prompt - The prompt to use
   * @param {string} options.imageSize - Size key (standard, landscape, portrait)
   * @param {string[]} options.referenceImageUrls - Asset URLs for reference-based generation
   */
  const generate = useCallback(async (options = {}) => {
    const promptToUse = options.prompt || prompt;
    const sizeToUse = options.imageSize || imageSize;
    const refs = options.referenceImageUrls || referenceImageUrls;

    if (!promptToUse.trim()) return null;

    setIsGenerating(true);
    setError(null);
    setGeneratedAd(null);
    setLayers(null);

    // Update state with provided values
    if (options.prompt) setPrompt(options.prompt);
    if (options.imageSize) setImageSize(options.imageSize);
    if (options.referenceImageUrls) setReferenceImageUrls(options.referenceImageUrls);

    // Validate brandKit is loaded before generating
    if (!brandKit?.id) {
      throw new Error("Brand kit not loaded. Please set up your brand first.");
    }

    try {
      console.log("Generating with:", {
        branding_id: brandKit.id,
        format: sizeToUse,
        custom_instructions: promptToUse,
      });

      const response = await fetch("/api/ads/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          branding_id: brandKit.id,
          format: sizeToUse,
          custom_instructions: promptToUse,
        }),
      });

      const data = await response.json();

      console.log("Generate response:", data);

      if (!response.ok) {
        throw new Error(data.error || data.message || "Failed to generate ad");
      }

      console.log("Setting generatedAd:", data.ad);
      setGeneratedAd(data.ad);
      return data.ad;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setIsGenerating(false);
    }
  }, [prompt, imageSize, referenceImageUrls, brandKit]);

  /**
   * Get text recommendations from Claude and add as layers
   */
  const addTextRecommendations = useCallback(async (adId, imageUrl, imageWidth, imageHeight) => {
    try {
      // Get text recommendations from Claude
      const recResponse = await fetch("/api/ads/recommend-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageUrl,
          originalPrompt: prompt,
          imageWidth,
          imageHeight,
        }),
      });

      const recData = await recResponse.json();

      if (!recResponse.ok) {
        console.log("Text recommendations request failed:", recData.error || "Unknown error");
        setWarning("Text suggestions unavailable - you can add text manually in the editor");
        return [];
      }

      if (!recData.textLayers?.length) {
        console.log("No text recommendations available");
        return [];
      }

      // Add each text layer to the ad
      const addedLayers = [];
      for (const textLayer of recData.textLayers) {
        try {
          const addResponse = await fetch(`/api/ads/${adId}/layers/add-text`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              content: textLayer.content,
              x: textLayer.x,
              y: textLayer.y,
              style: textLayer.style,
            }),
          });

          const addData = await addResponse.json();
          if (addResponse.ok && addData.layer) {
            addedLayers.push(addData.layer);
          }
        } catch (layerErr) {
          console.error("Failed to add text layer:", layerErr);
        }
      }

      return addedLayers;
    } catch (err) {
      console.error("Failed to get text recommendations:", err);
      setWarning("Text suggestions unavailable - you can add text manually in the editor");
      return [];
    }
  }, [prompt]);

  /**
   * Prepare the editor with base image layer + text recommendations
   * (No more foreground/background decomposition - just localized editing)
   */
  const prepareEditor = useCallback(async (adId) => {
    if (!adId || !generatedAd) return null;

    setIsDecomposing(true); // Reusing this state for "preparing"
    setError(null);

    try {
      // Create base image layer via API
      const response = await fetch(`/api/ads/${adId}/layers/init`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to initialize layers");
      }

      // Get text recommendations and add them as layers
      const textLayers = await addTextRecommendations(
        adId,
        generatedAd.image_url,
        generatedAd.image_width,
        generatedAd.image_height
      );

      // Combine base layer with text layers
      const allLayers = [...(data.layers || []), ...textLayers];
      setLayers(allLayers);

      return allLayers;
    } catch (err) {
      setError(err.message);
      return null;
    } finally {
      setIsDecomposing(false);
    }
  }, [generatedAd, addTextRecommendations]);

  /**
   * Regenerate with the same prompt
   */
  const regenerate = useCallback(async () => {
    return generate();
  }, [generate]);

  /**
   * Reset all state for a new generation
   */
  const reset = useCallback(() => {
    setPrompt("");
    setReferenceImageUrls([]);
    setGeneratedAd(null);
    setLayers(null);
    setError(null);
    setWarning(null);
    setTypewriterText(null);
    setIsTypewriting(false);
  }, []);

  /**
   * Clear just the result to regenerate
   */
  const clearResult = useCallback(() => {
    setGeneratedAd(null);
    setLayers(null);
    setError(null);
    setWarning(null);
  }, []);

  // Clear warning after a delay (auto-dismiss)
  useEffect(() => {
    if (warning) {
      const timeout = setTimeout(() => {
        if (isMountedRef.current) {
          setWarning(null);
        }
      }, 8000); // Auto-dismiss after 8 seconds
      return () => clearTimeout(timeout);
    }
  }, [warning]);

  return {
    // Prompt state
    prompt,
    setPrompt,
    imageSize,
    setImageSize,
    referenceImageUrls,
    setReferenceImageUrls,

    // Typewriter state
    typewriterText,
    isTypewriting,

    // Brand context (internal)
    brandLoading,

    // Loading states
    isEnhancing,
    isGenerating,
    isDecomposing,
    isLoading: isEnhancing || isGenerating || isDecomposing,

    // Results
    generatedAd,
    layers,
    error,
    warning,
    clearWarning: () => setWarning(null),

    // Actions
    enhancePrompt,
    generate,
    prepareEditor,
    regenerate,
    reset,
    clearResult,
  };
}
