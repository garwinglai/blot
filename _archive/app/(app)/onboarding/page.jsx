"use client";

import { useState } from "react";
import { useOnboardingAuth } from "./hooks/useOnboardingAuth";
import { useOnboardingState } from "./hooks/useOnboardingState";
import { useOnboardingChat } from "./hooks/useOnboardingChat";
import OnboardingLoadingScreen from "./components/OnboardingLoadingScreen";
import OnboardingHeader from "./components/OnboardingHeader";
import OnboardingChat from "./components/OnboardingChat";

export default function OnboardingPage() {
  const [inputMessage, setInputMessage] = useState("");

  // Authentication
  const { user, isChecking } = useOnboardingAuth();

  // Onboarding state management
  const {
    messages,
    setMessages,
    currentStep,
    setCurrentStep,
    onboardingComplete,
    setOnboardingComplete,
    isLoading: isLoadingState,
  } = useOnboardingState(user);

  // Chat functionality
  const { isLoading, handleSendMessage, handleSkipAction } = useOnboardingChat(
    user,
    setMessages,
    setCurrentStep,
    setOnboardingComplete
  );

  // Wrapper to clear input after sending
  const handleSendMessageWrapper = async (message) => {
    setInputMessage("");
    await handleSendMessage(message);
  };

  // Show loading screen while checking auth or loading state
  if (isChecking || isLoadingState) {
    return <OnboardingLoadingScreen />;
  }

  // Don't render if no user (will redirect)
  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen bg-bg-light flex items-center justify-center">
      <div className="max-w-4xl w-full mx-auto px-4 py-8">
        <OnboardingHeader currentStep={currentStep} />
        <OnboardingChat
          messages={messages}
          isLoading={isLoading}
          inputMessage={inputMessage}
          setInputMessage={setInputMessage}
          onSendMessage={handleSendMessageWrapper}
          onSkipAction={handleSkipAction}
          onboardingComplete={onboardingComplete}
        />
      </div>
    </div>
  );
}
