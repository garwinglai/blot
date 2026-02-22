"use client";

import { useState } from "react";
import { motion } from "motion/react";
import ReactMarkdown from "react-markdown";
import ThinkingIndicator from "./ThinkingIndicator";
import { parseContent } from "./parseContent";
import { ApprovalCard } from "../ApprovalCard";
import ToolErrorCard from "../ApprovalCard/ToolErrorCard";

const USER_MENTION_COLORS = {
  asset: "text-grape",
  integration: "nav-glow-text",
};

const AI_MENTION_COLORS = {
  asset: "text-plum",
  integration: "nav-glow-text",
};

/** Markdown rendering for AI messages (shared across variants). */
const markdownComponents = {
  p: ({ children }) => <p className="mb-4 last:mb-0">{children}</p>,
  strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
  ul: ({ children }) => <ul className="list-disc list-inside my-2">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal list-inside my-2">{children}</ol>,
  li: ({ children }) => <li className="my-0.5">{children}</li>,
  h2: ({ children }) => <h2 className="text-base font-semibold mt-5 mb-2">{children}</h2>,
  h3: ({ children }) => <h3 className="text-sm font-semibold mt-4 mb-1.5">{children}</h3>,
  hr: () => <hr className="my-4 border-slate/20" />,
  img: ({ src, alt }) => (
    <img
      src={src}
      alt={alt || ""}
      className="my-3 rounded-lg max-w-xs max-h-64 object-contain border border-silver/30"
      loading="lazy"
    />
  ),
};

function MessageContent({ content, isUser, variant }) {
  const isCampaign = variant === "campaign";

  // AI messages: always use markdown rendering
  if (!isUser) {
    const textColor = "text-ink";
    return (
      <div className={`leading-relaxed ${textColor} ${isCampaign ? "text-sm" : ""} [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:list-inside [&_ul]:my-2 [&_li]:my-0.5`}>
        <ReactMarkdown components={markdownComponents}>{content}</ReactMarkdown>
      </div>
    );
  }

  // User messages in campaign chat: also markdown
  if (isCampaign) {
    return (
      <div className="text-sm leading-relaxed text-paper [&_strong]:font-semibold">
        <ReactMarkdown components={markdownComponents}>{content}</ReactMarkdown>
      </div>
    );
  }

  // User messages in home chat: plain text with mention highlighting
  const parts = parseContent(content);
  const colors = USER_MENTION_COLORS;
  return (
    <p className="whitespace-pre-wrap leading-relaxed text-paper">
      {parts.map((part, index) => {
        if (part.type === "mention") {
          return (
            <span key={index} className={`font-medium ${colors[part.mentionType]}`}>
              {part.content}
            </span>
          );
        }
        return <span key={index}>{part.content}</span>;
      })}
    </p>
  );
}

export default function ChatMessage({ message, isThinking = false, isStreaming = false, variant, thinkingStep, thinkingContent, pipelineSteps, conversationId, isLatestPendingMessage = false, onRefetchMessages, onRejectWithFollowUp }) {
  const isUser = message?.role === "user";

  if (isThinking) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="py-2"
      >
        <ThinkingIndicator step={thinkingStep} content={thinkingContent} pipelineSteps={pipelineSteps} />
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

  // AI message - left justified, no bubble, just text; show ApprovalCard when pending_action
  // cascadedPendingAction: after approving campaign draft, creative batch is auto-generated and shown here
  // rejected: when user clicks Reject, card disappears and we send follow-up so AI asks what else to help with
  const [cascadedPendingAction, setCascadedPendingAction] = useState(null);
  const [rejected, setRejected] = useState(false);
  const pendingAction = cascadedPendingAction || message.metadata?.pending_action;

  const handleApprovalSuccess = (result) => {
    if (result?.creative_batch_pending) {
      setCascadedPendingAction(result.creative_batch_pending);
    } else if (result?.final_review_pending) {
      setCascadedPendingAction(result.final_review_pending);
    } else {
      setCascadedPendingAction(null);
      onRefetchMessages?.();
    }
  };

  const handleReject = () => {
    setRejected(true);
    setCascadedPendingAction(null);
    // Image request reject: API already inserts follow-up "Draft saved. What would you like to change..."
    if (pendingAction?.action !== "approve_image_request") {
      onRejectWithFollowUp?.();
    }
    onRefetchMessages?.();
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      className="py-3"
    >
      <div className={variant === "campaign" ? "text-ink text-sm" : "text-ink leading-relaxed"}>
        <MessageContent content={message.content} isUser={false} variant={variant} />
        {message.metadata?.tool_error && (
          <ToolErrorCard toolError={message.metadata.tool_error} />
        )}
        {isStreaming && (
          <motion.span
            className="inline-block w-2 h-4 bg-plum ml-0.5"
            animate={{ opacity: [1, 0] }}
            transition={{ duration: 0.5, repeat: Infinity }}
          />
        )}
      </div>
      {/* Superseded campaign draft: show history trace instead of empty space */}
      {!rejected && pendingAction?.action === "approve_campaign_draft" && !isLatestPendingMessage && (
        <p className="mt-3 text-sm text-slate/80 italic">Campaign draft updated</p>
      )}
      {/* Rejected campaign draft: show trace after card removed */}
      {rejected && pendingAction?.action === "approve_campaign_draft" && (
        <p className="mt-3 text-sm text-slate/80 italic">Campaign rejected, draft saved</p>
      )}
      {!rejected && pendingAction && isLatestPendingMessage && (
        <ApprovalCard
          pendingAction={pendingAction}
          conversationId={conversationId}
          onSuccess={handleApprovalSuccess}
          onReject={handleReject}
        />
      )}
    </motion.div>
  );
}
