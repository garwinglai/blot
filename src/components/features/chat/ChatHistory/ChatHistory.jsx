"use client";

import { useRef, useEffect } from "react";
import { AnimatePresence } from "motion/react";
import { ChatMessage } from "../ChatMessage";

export default function ChatHistory({ messages = [], isLoading = false, streamingContent = "" }) {
  const containerRef = useRef(null);

  // Auto-scroll to bottom when new messages arrive or streaming content updates
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight;
    }
  }, [messages, isLoading, streamingContent]);

  return (
    <div
      ref={containerRef}
      className="space-y-4 px-1 py-4"
    >
      <AnimatePresence mode="popLayout">
        {messages.map((message) => (
          <ChatMessage key={message.id} message={message} />
        ))}
        {/* Show streaming content as it comes in */}
        {streamingContent && (
          <ChatMessage
            key="streaming"
            message={{ role: "assistant", content: streamingContent }}
            isStreaming
          />
        )}
        {/* Show thinking indicator only when loading but no streaming yet */}
        {isLoading && !streamingContent && (
          <ChatMessage key="thinking" isThinking />
        )}
      </AnimatePresence>
    </div>
  );
}
