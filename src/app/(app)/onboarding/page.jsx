"use client";

import { useState, useEffect, useRef } from "react";
import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";
import MessageBubble from "@/components/chat/MessageBubble";
import LoadingBubble from "@/components/chat/LoadingBubble";
import ChatInput from "@/components/chat/ChatInput";
import AnimatedLumiLogo from "@/components/chat/AnimatedLumiLogo";

export default function OnboardingPage() {
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [user, setUser] = useState(null);
  const [onboardingComplete, setOnboardingComplete] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [totalSteps, setTotalSteps] = useState(6); // Total fields to collect
  const messagesEndRef = useRef(null);
  const supabase = createClient();
  const router = useRouter();

  // Check authentication and restore previous state if available
  useEffect(() => {
    async function checkUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/sign-in");
        return;
      }

      setUser(user);

      // Check if user has existing onboarding state
      const { data: userProfile, error: profileError } = await supabase
        .from("user_profiles")
        .select("onboarding_state, onboarding_completed")
        .eq("user_id", user.id)
        .single();

      // If onboarding is already completed, redirect to campaigns
      if (userProfile?.onboarding_completed) {
        console.log("✅ Onboarding already completed, redirecting...");
        router.push("/campaigns/create");
        return;
      }

      // Restore previous conversation if available
      if (userProfile?.onboarding_state?.messages) {
        console.log("📦 Restoring previous onboarding session");
        const savedState = userProfile.onboarding_state;

        // Convert saved messages to frontend format
        const restoredMessages = savedState.messages.map((msg, index) => {
          const messageType = msg.id?.[2]; // "AIMessage" or "HumanMessage"
          const isAI = messageType === "AIMessage";

          return {
            id: `restored-${index}`,
            type: isAI ? "assistant" : "user",
            content: msg.kwargs?.content || "",
            timestamp: new Date().toLocaleTimeString(),
            shouldTypewrite: false, // Don't typewrite restored messages
            showSkipButton:
              msg.kwargs?.additional_kwargs?.showSkipButton || false,
            skipField: msg.kwargs?.additional_kwargs?.skipField,
            skipContext: msg.kwargs?.additional_kwargs?.skipContext,
          };
        });

        setMessages(restoredMessages);
        console.log(`✅ Restored ${restoredMessages.length} messages`);

        // Restore progress
        if (savedState.missingInfo) {
          const completed = totalSteps - savedState.missingInfo.length;
          setCurrentStep(completed);
        }
        if (savedState.onboardingComplete) {
          setOnboardingComplete(true);
          setCurrentStep(totalSteps);
        }
      } else {
        // Fresh start - show welcome message
        console.log("🆕 Starting fresh onboarding");
        const welcomeMessage = {
          id: "welcome",
          type: "assistant",
          content: `Welcome to Lumi! 👋\n\nI&apos;m here to help you get started. Let&apos;s learn about your business so I can create amazing marketing content for you.\n\nTo get started, can you tell me your business name?`,
          timestamp: new Date().toLocaleTimeString(),
          shouldTypewrite: true,
        };

        setMessages([welcomeMessage]);
        setCurrentStep(0); // Start at step 0
      }
    }

    checkUser();
  }, [supabase, router]);

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Note: Removed auto-redirect. User now clicks button to continue.

  const handleSendMessage = async (
    message,
    isSkip = false,
    skipField = null,
    skipContext = null
  ) => {
    if (!message.trim() || !user) return;

    // Add user message optimistically (only if not skipping)
    if (!isSkip) {
      const userMessage = {
        id: `temp-${Date.now()}`,
        type: "user",
        content: message,
        timestamp: new Date().toLocaleTimeString(),
        shouldTypewrite: false,
      };
      setMessages((prev) => [...prev, userMessage]);
    } else {
      console.log(`⏭️ Handling skip for ${skipField} in ${skipContext}`);
    }

    setInputMessage("");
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
      const aiMessage = {
        id: Date.now(),
        type: "assistant",
        content: data.response,
        timestamp: new Date().toLocaleTimeString(),
        shouldTypewrite: true,
        showSkipButton: data.metadata?.showSkipButton || false,
        skipField: data.metadata?.skipField,
        skipContext: data.metadata?.skipContext,
      };

      setMessages((prev) => [...prev, aiMessage]);

      // Update progress
      if (data.metadata?.missingInfo) {
        const completed = totalSteps - data.metadata.missingInfo.length;
        setCurrentStep(completed);
      }

      // Check if onboarding is complete
      if (data.metadata?.onboardingComplete) {
        console.log("✅ Onboarding complete!");
        setOnboardingComplete(true);
        setCurrentStep(totalSteps);
      }
    } catch (error) {
      console.error("❌ Error in handleSendMessage:", error);

      // Remove temp user message on error (only if not skipping)
      if (!isSkip) {
        setMessages((prev) =>
          prev.filter((msg) => !msg.id.toString().startsWith("temp-"))
        );
      }

      const errorMessage = {
        id: Date.now() + 1,
        type: "assistant",
        content: `Sorry, I encountered an error: ${error.message}`,
        timestamp: new Date().toLocaleTimeString(),
        shouldTypewrite: false,
      };

      setMessages((prev) => [...prev, errorMessage]);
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
    setCurrentStep((prev) => Math.min(prev + 1, totalSteps));
    
    await handleSendMessage("skip", true, skipField, skipContext);
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg-light">
        <div className="text-center">
          <AnimatedLumiLogo size="large" />
          <p className="mt-4 text-neutral-dark">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg-light">
      <div className="max-w-4xl mx-auto px-4 py-8">
        {/* Header */}
        <div className="text-center mb-4">
          <AnimatedLumiLogo size="medium" />
          <h1 className="text-3xl font-bold text-bg-dark mt-4">
            Welcome to Lumi
          </h1>
          <p className="text-neutral-dark mt-2">
            Let&apos;s get to know your business
          </p>

          {/* Progress Circles */}
          <div className="flex items-center justify-center gap-2 mt-8">
            {Array.from({ length: totalSteps }).map((_, index) => (
              <div
                key={index}
                className={`w-2.5 h-2.5 rounded-full transition-all duration-300 ${
                  index < currentStep
                    ? "bg-primary scale-110"
                    : index === currentStep
                    ? "bg-primary/50 scale-125 animate-pulse"
                    : "bg-neutral-light/50"
                }`}
              />
            ))}
          </div>
        </div>

        {/* Chat Container */}
        <div className="bg-white rounded-3xl shadow-sm border border-neutral-light/20 overflow-hidden">
          <div className="h-[600px] flex flex-col">
            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-6 py-8">
              <div className="space-y-3">
                {messages.map((message, index) => {
                  const isLastAssistant =
                    message.type === "assistant" &&
                    index ===
                      messages.map((m) => m.type).lastIndexOf("assistant");

                  return (
                    <MessageBubble
                      key={message.id}
                      message={message}
                      isLatest={isLastAssistant}
                      isWaitingForNewResponse={isLoading}
                      onSkipAction={handleSkipAction}
                    />
                  );
                })}
                {isLoading &&
                  (messages.length === 0 ||
                    messages[messages.length - 1].type !== "assistant") && (
                    <LoadingBubble />
                  )}
                <div ref={messagesEndRef} />
              </div>
            </div>

            {/* Input or Completion Button */}
            {!onboardingComplete ? (
              <div className="border-t border-neutral-light/20 px-6 py-4">
                <ChatInput
                  inputMessage={inputMessage}
                  setInputMessage={setInputMessage}
                  isLoading={isLoading}
                  onSendMessage={handleSendMessage}
                />
              </div>
            ) : (
              <div className="border-t border-neutral-light/20 px-6 py-6 text-center bg-gradient-to-t from-primary/5 to-white">
                <button
                  onClick={() => router.push("/campaigns/create")}
                  className="px-12 py-4 bg-primary text-white rounded-full hover:bg-primary/90 transition-all duration-300 shadow-lg hover:shadow-xl font-medium text-base"
                >
                  Create your first campaign →
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Progress Indicator */}
        <div className="mt-6 text-center text-sm text-neutral-dark">
          <p>Step by step, we&apos;ll build your profile</p>
        </div>
      </div>
    </div>
  );
}
