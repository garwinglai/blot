"use client";

import { useRef, useEffect } from "react";
import { AnimatePresence } from "motion/react";
import { ChatMessage } from "../ChatMessage";

export default function ChatHistory({ messages = [], isLoading = false, streamingContent = "", thinkingStep, thinkingContent, pipelineSteps, variant, conversationId }) {
  const containerRef = useRef(null);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, isLoading, streamingContent, thinkingContent]);

  return (
    <div ref={containerRef} className="space-y-4 px-1 py-4">
      <AnimatePresence mode="popLayout">
        {messages.map((message) => (
          <ChatMessage key={message.id} message={message} variant={variant} conversationId={conversationId} />
        ))}
        {streamingContent && (
          <ChatMessage
            key="streaming"
            message={{ role: "assistant", content: streamingContent }}
            isStreaming
            variant={variant}
          />
        )}
        {isLoading && !streamingContent && (
          <ChatMessage key="thinking" isThinking thinkingStep={thinkingStep} thinkingContent={thinkingContent} pipelineSteps={pipelineSteps} />
        )}
      </AnimatePresence>
    </div>
  );
}
