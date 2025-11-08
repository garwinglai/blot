/**
 * OnboardingChat Component
 *
 * Chat container with messages, input, and completion button
 */

import { useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import MessageBubble from "@/components/chat/MessageBubble";
import LoadingBubble from "@/components/chat/LoadingBubble";
import ChatInput from "@/components/chat/ChatInput";

export default function OnboardingChat({
  messages,
  isLoading,
  inputMessage,
  setInputMessage,
  onSendMessage,
  onSkipAction,
  onboardingComplete,
}) {
  const messagesEndRef = useRef(null);
  const router = useRouter();

  // Scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  return (
    <div className="rounded-3xl border border-neutral-light/40 overflow-hidden">
      <div className="h-[600px] flex flex-col px-6 py-8">
        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-1">
          <div className="space-y-3">
            {messages.map((message, index) => {
              const isLastAssistant =
                message.type === "assistant" &&
                index === messages.map((m) => m.type).lastIndexOf("assistant");

              return (
                <MessageBubble
                  key={message.id}
                  message={message}
                  isLatest={isLastAssistant}
                  isWaitingForNewResponse={isLoading}
                  onSkipAction={onSkipAction}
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
          <ChatInput
            inputMessage={inputMessage}
            setInputMessage={setInputMessage}
            isLoading={isLoading}
            onSendMessage={onSendMessage}
          />
        ) : (
          <div className="text-center mt-4">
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
  );
}
