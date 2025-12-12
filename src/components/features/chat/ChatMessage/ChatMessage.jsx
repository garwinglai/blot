"use client";

import { motion } from "motion/react";
import ThinkingIndicator from "./ThinkingIndicator";

/**
 * Parse content to highlight @, #, / mentions
 */
function parseContent(content) {
  const mentionRegex = /([@#/])([^\s]+)/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = mentionRegex.exec(content)) !== null) {
    // Add text before mention
    if (match.index > lastIndex) {
      parts.push({
        type: "text",
        content: content.slice(lastIndex, match.index),
      });
    }

    // Add mention
    const trigger = match[1];
    const mentionType =
      trigger === "@" ? "asset" : trigger === "#" ? "brand" : "integration";
    parts.push({
      type: "mention",
      trigger,
      mentionType,
      content: match[0],
    });

    lastIndex = match.index + match[0].length;
  }

  // Add remaining text
  if (lastIndex < content.length) {
    parts.push({
      type: "text",
      content: content.slice(lastIndex),
    });
  }

  return parts;
}

const MENTION_COLORS = {
  asset: "text-grape",
  brand: "text-grape",
  integration: "nav-glow-text",
};

function MessageContent({ content, isUser }) {
  const parts = parseContent(content);

  return (
    <p className="whitespace-pre-wrap leading-relaxed">
      {parts.map((part, index) => {
        if (part.type === "mention") {
          // Always use colored mentions - grape for @ and #, gradient for /
          return (
            <span
              key={index}
              className={`font-medium ${MENTION_COLORS[part.mentionType]}`}
            >
              {part.content}
            </span>
          );
        }
        return <span key={index}>{part.content}</span>;
      })}
    </p>
  );
}

export default function ChatMessage({ message, isThinking = false, isStreaming = false }) {
  const isUser = message?.role === "user";

  // Thinking indicator (before response starts)
  if (isThinking) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="py-2"
      >
        <ThinkingIndicator />
      </motion.div>
    );
  }

  if (!message) return null;

  // User message - left justified in ink box
  if (isUser) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.05 }}
        className="py-2"
      >
        <div
          className="inline-block bg-ink text-paper px-4 py-3 max-w-[85%]"
          style={{ borderRadius: "12px 12px 12px 0" }}
        >
          <MessageContent content={message.content} isUser={true} />
        </div>
      </motion.div>
    );
  }

  // AI message - left justified, no bubble, just text
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      className="py-3"
    >
      <div className="text-ink leading-relaxed">
        <MessageContent content={message.content} isUser={false} />
        {isStreaming && (
          <motion.span
            className="inline-block w-2 h-4 bg-plum ml-0.5"
            animate={{ opacity: [1, 0] }}
            transition={{ duration: 0.5, repeat: Infinity }}
          />
        )}
      </div>
    </motion.div>
  );
}
