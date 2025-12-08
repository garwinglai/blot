/**
 * useOnboardingChat Hook
 *
 * Handles chat message sending, API communication, and skip actions
 */

import { useState } from "react";
import { createUserMessage, createAIMessage, createErrorMessage } from "../utils/messageTransformers";
import { calculateProgress } from "../utils/progressCalculator";
import { TOTAL_ONBOARDING_STEPS } from "../constants";

export function useOnboardingChat(
  user,
  setMessages,
  setCurrentStep,
  setOnboardingComplete
) {
  const [isLoading, setIsLoading] = useState(false);

  const handleSendMessage = async (
    message,
    isSkip = false,
    skipField = null,
    skipContext = null
  ) => {
    if (!message.trim() || !user) return;

    // Add user message optimistically (only if not skipping)
    if (!isSkip) {
      setMessages((prev) => [...prev, createUserMessage(message)]);
    } else {
      console.log(`⏭️ Handling skip for ${skipField} in ${skipContext}`);
    }

    setIsLoading(true);

    try {
      const response = await fetch("/api/onboarding/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: isSkip ? "skip" : message,
          isSkip,
          skipField,
          skipContext,
        }),
      });

      const data = await response.json();

      console.log("📦 API Response:", data);

      if (!response.ok) {
        throw new Error(data.error || "Failed to get response");
      }

      if (!data.response) {
        throw new Error("No response content from API");
      }

      // Add AI response with typewriter effect
      setMessages((prev) => [...prev, createAIMessage(data.response, data.metadata)]);

      // Update progress
      if (data.metadata?.missingInfo) {
        const completed = calculateProgress(
          data.metadata.missingInfo,
          TOTAL_ONBOARDING_STEPS
        );
        setCurrentStep(completed);
      }

      // Check if onboarding is complete
      if (data.metadata?.onboardingComplete) {
        console.log("✅ Onboarding complete!");
        setOnboardingComplete(true);
        setCurrentStep(TOTAL_ONBOARDING_STEPS);
      }
    } catch (error) {
      console.error("❌ Error in handleSendMessage:", error);

      // Remove temp user message on error (only if not skipping)
      if (!isSkip) {
        setMessages((prev) =>
          prev.filter((msg) => !msg.id.toString().startsWith("temp-"))
        );
      }

      setMessages((prev) => [...prev, createErrorMessage(error.message)]);
    } finally {
      setIsLoading(false);
      console.log("✅ Loading complete, isLoading set to false");
    }
  };

  const handleSkipAction = async (skipField, skipContext) => {
    console.log(
      `⏭️ Skip clicked - Field: ${skipField}, Context: ${skipContext}`
    );

    // Immediately advance progress circle for better UX
    setCurrentStep((prev) => Math.min(prev + 1, TOTAL_ONBOARDING_STEPS));

    await handleSendMessage("skip", true, skipField, skipContext);
  };

  return {
    isLoading,
    handleSendMessage,
    handleSkipAction,
  };
}
