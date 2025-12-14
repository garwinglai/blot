/**
 * useOnboardingState Hook
 *
 * Handles fetching and restoring onboarding state from the database
 */

import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { transformBackendMessage, createWelcomeMessage } from "../utils/messageTransformers";
import { calculateProgress } from "../utils/progressCalculator";
import { TOTAL_ONBOARDING_STEPS } from "../constants";

export function useOnboardingState(user) {
  const [messages, setMessages] = useState([]);
  const [currentStep, setCurrentStep] = useState(0);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const supabase = createClient();

  useEffect(() => {
    if (!user) return;

    async function loadOnboardingState() {
      try {
        const { data: userProfile } = await supabase
          .from("user_profiles")
          .select("onboarding_state, onboarding_completed")
          .eq("user_id", user.id)
          .single();

        // Restore previous conversation if available
        if (userProfile?.onboarding_state?.messages) {
          console.log("📦 Restoring previous onboarding session");
          const savedState = userProfile.onboarding_state;

          // Transform saved messages to frontend format
          const restoredMessages = savedState.messages.map((msg, index) =>
            transformBackendMessage(msg, index)
          );

          setMessages(restoredMessages);
          console.log(`✅ Restored ${restoredMessages.length} messages`);

          // Restore progress
          if (savedState.missingInfo) {
            const completed = calculateProgress(
              savedState.missingInfo,
              TOTAL_ONBOARDING_STEPS
            );
            setCurrentStep(completed);
          }

          if (savedState.onboardingComplete) {
            setOnboardingComplete(true);
            setCurrentStep(TOTAL_ONBOARDING_STEPS);
          }
        } else {
          // Fresh start - show welcome message
          console.log("🆕 Starting fresh onboarding");
          setMessages([createWelcomeMessage()]);
          setCurrentStep(0);
        }
      } catch (error) {
        console.error("❌ Error loading onboarding state:", error);
        // On error, start fresh
        setMessages([createWelcomeMessage()]);
        setCurrentStep(0);
      } finally {
        setIsLoading(false);
      }
    }

    loadOnboardingState();
  }, [user, supabase]);

  return {
    messages,
    setMessages,
    currentStep,
    setCurrentStep,
    onboardingComplete,
    setOnboardingComplete,
    isLoading,
  };
}
