"use client";

import { useRef, useEffect } from "react";
import { AnimatePresence } from "motion/react";
import { ChatMessage } from "../ChatMessage";

function getLatestPendingMessageId(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m?.role === "assistant" && m?.metadata?.pending_action) {
      return m.id;
    }
  }
  return null;
}

export default function ChatHistory({ messages = [], isLoading = false, streamingContent = "", thinkingStep, thinkingContent, pipelineSteps, variant, conversationId, onRefetchMessages }) {
  const containerRef = useRef(null);
  const latestPendingId = getLatestPendingMessageId(messages);

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, isLoading, streamingContent, thinkingContent]);

  return (
    <div ref={containerRef} className="space-y-4 px-1 py-4">
      <AnimatePresence mode="popLayout">
        {messages.map((message) => (
          <ChatMessage
            key={message.id}
            message={message}
            variant={variant}
            conversationId={conversationId}
            isLatestPendingMessage={message.role === "assistant" && message.id === latestPendingId}
            onRefetchMessages={onRefetchMessages}
          />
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
