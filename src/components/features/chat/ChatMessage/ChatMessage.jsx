"use client";

import { motion } from "motion/react";
import ReactMarkdown from "react-markdown";
import ThinkingIndicator from "./ThinkingIndicator";
import { parseContent } from "./parseContent";

const USER_MENTION_COLORS = {
  asset: "text-grape",
  brand: "text-grape",
  integration: "nav-glow-text",
};

const AI_MENTION_COLORS = {
  asset: "text-plum",
  brand: "text-plum",
  integration: "nav-glow-text",
};

/** Campaign chat: small type, markdown (bold, lists). Home chat: plain text + mentions. */
function MessageContent({ content, isUser, variant }) {
  if (variant === "campaign") {
    const textColor = isUser ? "text-paper" : "text-ink";
    return (
      <div className={`text-sm leading-relaxed ${textColor} [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:list-inside [&_ul]:my-2 [&_li]:my-0.5`}>
        <ReactMarkdown
          components={{
            p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
            strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
            ul: ({ children }) => <ul className="list-disc list-inside my-2">{children}</ul>,
            ol: ({ children }) => <ol className="list-decimal list-inside my-2">{children}</ol>,
            li: ({ children }) => <li>{children}</li>,
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    );
  }

  const parts = parseContent(content);
  const colors = isUser ? USER_MENTION_COLORS : AI_MENTION_COLORS;
  const textColor = isUser ? "text-paper" : "text-ink";
  return (
    <p className={`whitespace-pre-wrap leading-relaxed ${textColor}`}>
      {parts.map((part, index) => {
        if (part.type === "mention") {
          return (
            <span
              key={index}
              className={`font-medium ${colors[part.mentionType]}`}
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

export default function ChatMessage({ message, isThinking = false, isStreaming = false, variant }) {
  const isUser = message?.role === "user";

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
          className={`inline-block bg-ink text-paper px-4 py-3 max-w-[85%] ${variant === "campaign" ? "text-sm" : ""}`}
          style={{ borderRadius: "12px 12px 12px 0" }}
        >
          <MessageContent content={message.content} isUser={true} variant={variant} />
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
      <div className={variant === "campaign" ? "text-ink text-sm" : "text-ink leading-relaxed"}>
        <MessageContent content={message.content} isUser={false} variant={variant} />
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
